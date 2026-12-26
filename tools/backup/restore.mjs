#!/usr/bin/env node
// node tools/backup/restore.mjs <file.json.gz> [--yes] [--local] [--data-dir=DIR]
// Dry run unless --yes. Each key in the file replaces that key; other keys are left alone. STOP the
// server first: a running server writes its in-memory copy over the restored data.
import fs from 'node:fs';
import path from 'node:path';
import { openStore, decodeBackup, writeBackupFile } from '../../server/backupStore.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('Usage: node tools/backup/restore.mjs <file.json.gz> [--yes] [--local] [--data-dir=DIR]');
  process.exit(2);
}
const write = args.includes('--yes') && !args.includes('--dry-run');
const size = (v) => (v === undefined ? '-' : `${Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 1} entries`);
let store;
try {
  const backup = decodeBackup(fs.readFileSync(file));
  store = await openStore({ local: args.includes('--local'), dataDir: args.find((a) => a.startsWith('--data-dir='))?.slice(11) });
  const current = await store.read().catch((err) => {
    if (store.source === 'local' && /^No store found/.test(err.message)) return {};
    throw err;
  });
  console.log(`Backup from ${backup.createdAt} (${backup.source}). Target: ${store.source}.`);
  for (const [key, value] of Object.entries(backup.keys)) console.log(`  ${key}: ${size(current[key])} -> ${size(value)}`);
  if (!write) {
    console.log('Dry run: nothing written. Add --yes to restore (stop the server first).');
  } else {
    if (Object.keys(current).length) {
      console.log(`Current data saved first to ${writeBackupFile(path.dirname(path.resolve(file)), current, store.source, 'khelo-pre-restore')}`);
    }
    await store.write(backup.keys);
    console.log(`Restored ${Object.keys(backup.keys).length} keys.`);
  }
} catch (err) {
  console.error(`Restore failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await store?.close();
}
