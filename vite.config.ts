import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { kioskExitPlugin } from './kiosk-exit-plugin.ts';
import { ADMIN_PIN_SHA256 } from './src/lib/defaults.ts';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Paketlenmiş uygulamada Electron ana işlemi PIN özetini buradan okur (electron/main.cjs → readAdminPinHash); düz PIN yok */
function adminPinAsset(sha256: string): Plugin {
  return {
    name: 'admin-pin-asset',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'admin-pin.json', source: JSON.stringify({ sha256 }) });
    },
  };
}

/**
 * Üretim derlemesine İçerik Güvenlik Politikası (CSP): yalnızca paketle gelen betikler çalışır, dışarıya bağlantı yok.
 * Geliştirmede eklenmez (Vite HMR satır içi betik kullanır). 'self' file: → Electron'da dist/ file:// ile açılır.
 * Stil: framer-motion / React satır içi style kullanır. Görsel: özel ödül görselleri data: URL olarak saklanır.
 */
const CSP = [
  "default-src 'self' file:",
  "script-src 'self' file:",
  "style-src 'self' file: 'unsafe-inline'",
  "img-src 'self' file: data: blob:",
  "font-src 'self' file: data:",
  "connect-src 'self' file: data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig(() => {
  return {
    // göreceli yollar: paketlenmiş masaüstü uygulamasında dist/index.html file:// ile açılır
    base: './',
    // Admin panelinde gösterilen sürüm (tarayıcı modunda; masaüstünde app.getVersion kullanılır)
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    // PIN yalnızca SHA-256 özeti olarak (src/lib/defaults.ts → ADMIN_PIN_SHA256): Chrome-kiosk çıkış uç noktası + Electron için dist/admin-pin.json
    plugins: [react(), tailwindcss(), kioskExitPlugin(ADMIN_PIN_SHA256), adminPinAsset(ADMIN_PIN_SHA256), cspMeta()],
    server: {
      port: 5173,
      host: true,
      // kiosk tarayıcı profili (kilitli Chrome dosyaları) ve kiosk bayrak/log dosyaları izlenmez:
      // aksi halde kiosk açıkken dev sunucusu EBUSY ile çöker
      watch: { ignored: ['**/.kiosk-profile/**', '**/.kiosk-exit', '**/.kiosk-server.log'] },
    },
    // kullanılmayan N8AO efektinin bağımlılığı pakete girmesin (src/stubs/n8ao.ts)
    resolve: { alias: { n8ao: fileURLToPath(new URL('./src/stubs/n8ao.ts', import.meta.url)) } },
    // tek parça paket ~1,8 MB (three + R3F + postprocessing); sınır büyümeyi fark etmek için gerçek boyuta yakın
    build: { chunkSizeWarningLimit: 1900 },
    optimizeDeps: { include: ['three', '@react-three/fiber', '@react-three/postprocessing', 'postprocessing', 'framer-motion'] },
  };
});
