// Thin wrapper: trains the galirunner bot policy. See tools/train-runner.mjs.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
spawnSync(process.execPath, [fileURLToPath(new URL('./train-runner.mjs', import.meta.url)), 'galirunner'], { stdio: 'inherit' });
