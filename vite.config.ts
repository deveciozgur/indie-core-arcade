import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { kioskExitPlugin } from './kiosk-exit-plugin';
import { ADMIN_PIN } from './src/lib/defaults';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/** Paketlenmiş uygulamada Electron ana işlemi PIN'i buradan okur (electron/main.cjs → readAdminPin); kaynağı ADMIN_PIN sabiti */
function adminPinAsset(pin: string): Plugin {
  return {
    name: 'admin-pin-asset',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'admin-pin.json', source: JSON.stringify({ pin }) });
    },
  };
}

export default defineConfig(() => {
  return {
    // göreceli yollar: paketlenmiş masaüstü uygulamasında dist/index.html file:// ile açılır
    base: './',
    // Admin panelinde gösterilen sürüm (tarayıcı modunda; masaüstünde app.getVersion kullanılır)
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    // PIN tek kaynaktan (src/lib/defaults.ts → ADMIN_PIN = '7921'): Chrome-kiosk çıkış uç noktası + Electron için dist/admin-pin.json
    plugins: [react(), tailwindcss(), kioskExitPlugin(ADMIN_PIN), adminPinAsset(ADMIN_PIN)],
    server: {
      port: 5173,
      host: true,
      // kiosk tarayıcı profili (kilitli Chrome dosyaları) ve kiosk bayrak/log dosyaları izlenmez:
      // aksi halde kiosk açıkken dev sunucusu EBUSY ile çöker
      watch: { ignored: ['**/.kiosk-profile/**', '**/.kiosk-exit', '**/.kiosk-server.log'] },
    },
    build: { chunkSizeWarningLimit: 2500 },
    optimizeDeps: { include: ['three', '@react-three/fiber', '@react-three/drei', '@react-three/postprocessing', 'postprocessing', 'framer-motion'] },
  };
});
