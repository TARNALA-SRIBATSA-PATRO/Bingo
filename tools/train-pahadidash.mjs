// Thin wrapper: trains the pahadidash bot policy. See tools/train-runner.mjs.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
spawnSync(process.execPath, [fileURLToPath(new URL('./train-runner.mjs', import.meta.url)), 'pahadidash'], { stdio: 'inherit' });
