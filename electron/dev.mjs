// npm run electron:dev → Vite dev sunucusu + Electron (pencereli, DevTools açık, HMR)
import { spawn } from 'node:child_process';
import electronPath from 'electron';
import { createServer, loadEnv } from 'vite';

const server = await createServer();
await server.listen();
const url = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/';
console.log(`[electron:dev] ${url}`);

const child = spawn(String(electronPath), ['.'], {
  stdio: 'inherit',
  // yönetici PIN'i (.env.local → ICLP_ADMIN_PIN) ana sürece de geçirilir: geliştirmede dist/admin-pin.json yok
  env: { ...process.env, ELECTRON_DEV_URL: url, ICLP_ADMIN_PIN: loadEnv('development', process.cwd(), '').ICLP_ADMIN_PIN ?? '' },
});
child.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
