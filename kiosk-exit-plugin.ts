import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * Kiosk'tan PIN ile çıkış.
 * Tarayıcı kiosk penceresini kendisi kapatamaz; bu yüzden yerel sunucu (vite preview / dev) şu uç noktayı sunar:
 *   POST /__kiosk/exit  {"pin":"<PIN>"}
 * Güvenlik: yalnızca bu bilgisayardan (127.0.0.1 / ::1), yalnızca tam `application/json` içerik türüyle (başka sitelerden CORS ile
 * gönderilemez), Origin varsa yalnızca sunucunun kendi yerel kökeninden ve yalnızca doğru PIN ile çalışır. Başarılıysa:
 *   1) proje klasörüne `.kiosk-exit` bayrağı yazılır → başlatıcı (START_KIOSK_*) yeniden açma döngüsünden çıkar, sunucuyu kapatır
 *   2) yalnızca `.kiosk-profile` ile açılmış kiosk tarayıcısı kapatılır (kişisel Chrome pencerelerine dokunmaz)
 */
export const EXIT_FLAG = '.kiosk-exit';

function closeKioskBrowsers() {
  const opts = { detached: true, stdio: 'ignore' as const, windowsHide: true };
  if (process.platform === 'win32') {
    const ps =
      "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | " +
      "Where-Object { $_.CommandLine -like '*.kiosk-profile*' } | " +
      'ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }';
    spawn('powershell', ['-NoProfile', '-Command', ps], opts).unref();
  } else {
    spawn('pkill', ['-f', 'kiosk-profile'], opts).unref();
  }
}

function isLoopback(addr: string | undefined) {
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

/** İçerik türü tam olarak application/json olmalı ('text/plain; x=application/json' gibi CORS'suz gönderilebilen başlıklar reddedilir). */
function isJsonContentType(ct: string | undefined) {
  return (ct ?? '').split(';')[0].trim().toLowerCase() === 'application/json';
}

/**
 * Origin başlığı varsa sunucunun kendi yerel kökeni olmalı (localhost / 127.0.0.1 / [::1] ve aynı Host:port);
 * başka sitelerden (tarayıcı üzerinden) PIN denemesi yapılamaz. Origin yoksa (curl, başlatıcı) loopback denetimi yeterlidir.
 */
function isSameLocalOrigin(origin: string | undefined, host: string | undefined) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    const localHost = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
    return localHost && (u.protocol === 'http:' || u.protocol === 'https:') && (!host || u.host === host.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * PIN deneme sınırı (kaba kuvvet koruması, src/lib/pinGuard.ts ile aynı kural): ilk 5 hatalı deneme serbest, sonra her hatada
 * bekleme ikiye katlanır (30 sn → … en fazla 5 dk); 15 dk hatasız geçerse sayaç sıfırlanır. Kilitliyken doğru PIN de reddedilir (429).
 */
const guard = { fails: 0, lastFail: 0, lockUntil: 0 };
function pinAttempt(pin: string, adminPinSha256: string): 'ok' | 'wrong' | 'locked' {
  const now = Date.now();
  if (now < guard.lockUntil) return 'locked';
  if (now - guard.lastFail > 15 * 60_000) guard.fails = 0;
  // PIN düz metin olarak tutulmaz: gelen PIN'in SHA-256 özeti karşılaştırılır
  if (/^\d{4}$/.test(pin) && createHash('sha256').update(pin).digest('hex') === adminPinSha256) {
    guard.fails = 0;
    return 'ok';
  }
  guard.fails++;
  guard.lastFail = now;
  if (guard.fails >= 5) guard.lockUntil = now + Math.min(5 * 60_000, 30_000 * 2 ** (guard.fails - 5));
  return 'wrong';
}

function handler(root: string, adminPinSha256: string) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if ((req.url ?? '').split('?')[0] !== '/__kiosk/exit') return next();
    const json = (code: number, body: object) => {
      res.statusCode = code;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (
      req.method !== 'POST' ||
      !isLoopback(req.socket.remoteAddress) ||
      !isJsonContentType(req.headers['content-type']) ||
      !isSameLocalOrigin(req.headers.origin, req.headers.host)
    ) {
      return json(403, { ok: false });
    }
    let body = '';
    req.on('data', (c: Buffer) => {
      body += c.toString();
      if (body.length > 1024) req.destroy();
    });
    req.on('end', () => {
      let pin = '';
      try {
        pin = String(JSON.parse(body).pin ?? '');
      } catch {
        /* geçersiz gövde */
      }
      const r = pinAttempt(pin, adminPinSha256);
      if (r === 'locked') return json(429, { ok: false, locked: true });
      if (r === 'wrong') return json(401, { ok: false });
      try {
        writeFileSync(path.join(root, EXIT_FLAG), new Date().toISOString());
      } catch {
        /* bayrak yazılamasa da tarayıcı kapanır; başlatıcı yeniden açabilir */
      }
      json(200, { ok: true });
      // yanıt ekrana ulaşsın ("Kapatılıyor…"), sonra kiosk tarayıcısını kapat
      setTimeout(closeKioskBrowsers, 600);
    });
  };
}

export function kioskExitPlugin(adminPinSha256: string): Plugin {
  let root = process.cwd();
  return {
    name: 'kiosk-exit',
    configResolved(c) {
      root = c.root;
    },
    configureServer(server) {
      server.middlewares.use(handler(root, adminPinSha256));
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler(root, adminPinSha256));
    },
  };
}
