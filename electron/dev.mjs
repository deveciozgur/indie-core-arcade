// npm run electron:dev → Vite dev sunucusu + Electron (pencereli, DevTools açık, HMR)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import electronPath from 'electron';
import { createServer } from 'vite';

// Yönetici PIN'i tek kaynaktan (src/lib/defaults.ts → ADMIN_PIN): geliştirmede dist/admin-pin.json olmadığı için ana sürece aktarılır
const ADMIN_PIN = readFileSync(new URL('../src/lib/defaults.ts', import.meta.url), 'utf8').match(/ADMIN_PIN\s*=\s*'(\d{4})'/)?.[1] ?? '';

const server = await createServer();
await server.listen();
const url = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/';
console.log(`[electron:dev] ${url}`);

const child = spawn(String(electronPath), ['.'], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_DEV_URL: url, ICLP_ADMIN_PIN: ADMIN_PIN },
});
child.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
