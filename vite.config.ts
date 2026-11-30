import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { kioskExitPlugin } from './kiosk-exit-plugin';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Yönetici PIN'i kaynak kodda tutulmaz (repo herkese açık): `.env.local` → `ICLP_ADMIN_PIN=1234` (4 hane, git'e girmez).
 * PIN yoksa ya da 4 haneli değilse derleme/sunucu başlamaz; boş PIN ile kiosk çıkışı açık kalmasın.
 */
function adminPin(mode: string): string {
  const pin = loadEnv(mode, process.cwd(), '').ICLP_ADMIN_PIN ?? '';
  if (!/^\d{4}$/.test(pin)) {
    throw new Error("ICLP_ADMIN_PIN tanımlı değil ya da 4 haneli değil. Proje klasöründe .env.local dosyasına 'ICLP_ADMIN_PIN=1234' biçiminde ekleyin (.env.example).");
  }
  return pin;
}

/** Paketlenmiş uygulamada Electron ana işlemi PIN'i buradan okur (electron/main.cjs → readAdminPin) */
function adminPinAsset(pin: string): Plugin {
  return {
    name: 'admin-pin-asset',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'admin-pin.json', source: JSON.stringify({ pin }) });
    },
  };
}

export default defineConfig(({ mode }) => {
  const pin = adminPin(mode);
  return {
    // göreceli yollar: paketlenmiş masaüstü uygulamasında dist/index.html file:// ile açılır
    base: './',
    // Admin panelinde gösterilen sürüm (tarayıcı modunda; masaüstünde app.getVersion kullanılır) ve yönetici PIN'i
    define: { __APP_VERSION__: JSON.stringify(pkg.version), __ADMIN_PIN__: JSON.stringify(pin) },
    plugins: [react(), tailwindcss(), kioskExitPlugin(pin), adminPinAsset(pin)],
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
