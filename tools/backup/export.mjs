#!/usr/bin/env node
// node tools/backup/export.mjs <folder> [--local] [--data-dir=DIR]
// Writes every store key to <folder>/khelo-backup-<time>.json.gz. The file holds personal data and
// server secrets: keep it private.
import { openStore, writeBackupFile } from '../../server/backupStore.js';

const args = process.argv.slice(2);
const folder = args.find((a) => !a.startsWith('--'));
if (!folder) {
  console.error('Usage: node tools/backup/export.mjs <folder> [--local] [--data-dir=DIR]');
  process.exit(2);
}
let store;
try {
  store = await openStore({ local: args.includes('--local'), dataDir: args.find((a) => a.startsWith('--data-dir='))?.slice(11) });
  const keys = await store.read();
  if (!Object.keys(keys).length) throw new Error('The store is empty; no backup written.');
  const file = writeBackupFile(folder, keys, store.source);
  console.log(`Backed up ${Object.keys(keys).length} keys from ${store.source} to ${file}`);
} catch (err) {
  console.error(`Backup failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await store?.close();
}
