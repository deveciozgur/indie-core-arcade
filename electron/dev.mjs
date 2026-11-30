// npm run electron:dev → Vite dev sunucusu + Electron (pencereli, DevTools açık, HMR)
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import electronPath from 'electron';
import { createServer } from 'vite';

// Yönetici PIN özeti tek kaynaktan (src/lib/defaults.ts → ADMIN_PIN_SHA256): geliştirmede dist/admin-pin.json olmadığı için ana sürece aktarılır
const ADMIN_PIN_SHA256 = readFileSync(new URL('../src/lib/defaults.ts', import.meta.url), 'utf8').match(/ADMIN_PIN_SHA256\s*=\s*'([0-9a-f]{64})'/)?.[1] ?? '';

const server = await createServer();
await server.listen();
const url = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/';
console.log(`[electron:dev] ${url}`);

const child = spawn(String(electronPath), ['.'], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_DEV_URL: url, ICLP_ADMIN_PIN_SHA256: ADMIN_PIN_SHA256 },
});
child.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
