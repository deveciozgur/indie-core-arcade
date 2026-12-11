#!/usr/bin/env node
/**
 * Yönetici PIN'i sızıntı denetimi (repo herkese açık). Metindeki her rakam dizisinin her 4 haneli penceresi
 * SHA-256 ile PIN özetine karşı denetlenir; PIN hiçbir zaman ekrana yazılmaz.
 *
 *   node scripts/pin-scan.mjs --msg <dosya>   → commit mesajı (commit-msg kancası)
 *   node scripts/pin-scan.mjs --staged        → commit'e eklenen satırlar (pre-commit kancası)
 *   node scripts/pin-scan.mjs --tree          → git'te izlenen tüm metin dosyaları (CI)
 *
 * Kancalar: .githooks/ (npm install sırasında `prepare` ile core.hooksPath ayarlanır).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function pinHash() {
  return readFileSync(path.join(ROOT, 'src/lib/defaults.ts'), 'utf8').match(/export const ADMIN_PIN_SHA256\s*=\s*'([0-9a-f]{64})'/)?.[1] ?? null;
}

const sha = (s) => createHash('sha256').update(s).digest('hex');

/** Metinde PIN geçiyor mu (daha uzun bir sayının içinde de olsa) */
export function containsPin(text, hash = pinHash()) {
  if (!hash) return false;
  for (const run of text.match(/\d{4,}/g) ?? []) {
    for (let i = 0; i + 4 <= run.length; i++) if (sha(run.slice(i, i + 4)) === hash) return true;
  }
  return false;
}

/** PIN içeren rakam dizilerini tamamen yıldızla (yayın notları için) */
export function maskPin(text, hash = pinHash()) {
  return text.replace(/\d{4,}/g, (run) => (containsPin(run, hash) ? '*'.repeat(run.length) : run));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const fail = (where) => {
    console.error(`\n✗ ${where} yönetici PIN'ini içeriyor (repo herkese açık). Düzeltip tekrar deneyin; PIN hiçbir dosyada / mesajda yazılmamalı.\n`);
    process.exit(1);
  };
  if (args[0] === '--msg' && args[1]) {
    if (containsPin(readFileSync(args[1], 'utf8'))) fail('Commit mesajı');
  } else if (args[0] === '--staged') {
    const diff = execFileSync('git', ['diff', '--cached', '--no-color', '-U0'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    let file = '';
    for (const line of diff.split('\n')) {
      if (line.startsWith('+++ ')) file = line.slice(6);
      else if (line.startsWith('+') && containsPin(line)) fail(`Eklenen satır (${file})`);
    }
  } else if (args[0] === '--tree') {
    const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
    for (const f of files) {
      if (/\.(ico|png|jpe?g|gif|webp|woff2?|ttf|otf|mp3|wav|ogg|glb|exe|zip)$/i.test(f)) continue;
      let text;
      try {
        text = readFileSync(path.join(ROOT, f), 'utf8');
      } catch {
        continue;
      }
      if (containsPin(text)) fail(`İzlenen dosya (${f})`);
    }
    console.log(`✓ ${files.length} dosyada PIN yok`);
  } else {
    console.error('kullanım: node scripts/pin-scan.mjs --msg <dosya> | --staged | --tree');
    process.exit(2);
  }
}
