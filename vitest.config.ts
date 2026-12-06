import { defineConfig } from 'vitest/config';

// Birim testleri: oyun mantığı ve kalıcılık (src/**/*.test.ts). 3D sahne / React bileşenleri test edilmez.
// Uygulamanın vite.config.ts'i (React, Tailwind, kiosk eklentileri) bilerek kullanılmaz: testler saf Node'da koşar.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
  },
});
