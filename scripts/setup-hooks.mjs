// npm install / npm ci sonrası: git kancalarını .githooks/ klasöründen çalıştır (PIN sızıntı denetimi).
// Git yoksa veya klasör bir git deposu değilse sessizce geçer.
import { execFileSync } from 'node:child_process';

try {
  execFileSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' });
  execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'ignore' });
} catch {
  /* git yok: kanca kurulmaz */
}
