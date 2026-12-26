#!/usr/bin/env node
// node tools/privacy/erase.mjs <device id | usr_ id | friend code> [--yes] [--local] [--data-dir=DIR]
// Dry run unless --yes. STOP the server first, or use the admin page, which works on a live server.
import { openStore } from '../../server/backupStore.js';
import { erasePerson } from '../../server/privacy.js';

const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith('--'));
if (!id) {
  console.error('Usage: node tools/privacy/erase.mjs <device id | usr_ id | friend code> [--yes] [--local] [--data-dir=DIR]');
  process.exit(2);
}
let store;
try {
  store = await openStore({ local: args.includes('--local'), dataDir: args.find((a) => a.startsWith('--data-dir='))?.slice(11) });
  const keys = await store.read();
  const result = erasePerson(keys, id);
  if (result.notFound) console.log('Nothing found for that id.');
  else {
    for (const [label, n] of Object.entries(result.removed)) console.log(`  ${label}: ${n}`);
    if (args.includes('--yes')) {
      await store.write(Object.fromEntries(result.changed.map((k) => [k, keys[k]])));
      console.log(`Deleted from ${store.source}.`);
    } else console.log('Dry run: nothing written. Add --yes to delete.');
  }
} catch (err) {
  console.error(`Deletion failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await store?.close();
}
