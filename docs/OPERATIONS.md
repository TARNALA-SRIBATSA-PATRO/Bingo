# Operations

Backups, restore, monitoring, data deletion and expiry, and the launch checklist. Capacity and plan
sizes are in [SCALING.md](SCALING.md).

## 1. Backups

A backup is one gzip JSON file with every store key. It holds personal data and server secrets
(admin password hash, any saved API key): keep it private and never commit it.

```
node tools/backup/export.mjs <folder>                # PostgreSQL if DATABASE_URL is set, else server/data
node tools/backup/export.mjs <folder> --local        # always the local files
```

- **Admin page:** Settings, "Full server backup". Same format, without the admin password hash and the
  Gemini key. Limited to 3 downloads a minute. The older "Export backup" button holds statistics
  only and restores through the page, not through `restore.mjs`.
- **Scheduled:** `.github/workflows/backup.yml`, disabled by default. Add the repository secrets
  `BACKUP_DATABASE_URL` (the database's external connection string) and `BACKUP_PASSPHRASE` (long and
  random; also keep it in a password manager), set the repository variable `BACKUP_ENABLED=true`, and
  uncomment the `schedule` lines. Artifacts are encrypted and kept 14 days. The database must accept
  connections from GitHub runners.
- Turn on your database provider's own daily backups too (a paid plan).

Decrypt a downloaded artifact (with `BACKUP_PASSPHRASE` set in your shell):

```
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in FILE.json.gz.enc -out FILE.json.gz -pass env:BACKUP_PASSPHRASE
```

## 2. Restore

1. **Stop (suspend) the server.** A running server writes its in-memory copy over the restored data.
2. Dry run (the default): `node tools/backup/restore.mjs FILE.json.gz`. It prints each key with the
   entry counts now and in the file.
3. Write: add `--yes`. Each key in the file replaces that key; other keys are left alone. The current
   data is saved first as `khelo-pre-restore-*.json.gz` next to the backup file.
4. Start the server, check `/health` and the admin page.
5. Run any player deletions made after the backup was taken again (section 5).

Use `DATABASE_URL` to choose the target database; `--local` or `--data-dir=DIR` for local files.
Try a restore into an empty test database before you need one.

## 3. Uptime alerts and logs

- Health check URL: `https://<your site>/health` (503 while the server is shutting down).
- **Render:** set the health check path to `/health`; in the dashboard's notification settings, turn
  on email or Slack notices for failed deploys and unhealthy services.
- **UptimeRobot** or **Better Stack** have free tiers: add an HTTP monitor on `/health` and alert by
  email or phone. Check the current limits and terms of the free tier before relying on it.
- Watch `/api/admin/health` (admin sign-in needed): `runtime.lagP99Ms` above 500 or memory near the
  plan's limit means it is time to move up a plan.
- Set `LOG_FORMAT=json` for one JSON object per line (`t`, `level`, `msg`), which log search and log
  drains can filter. `LOG_LEVEL` is debug, info (default), warn or error.

## 4. Error tracking

- Built in: browser errors are grouped on the admin page; server events are in the admin event log
  and the host's logs.
- Optional, for alerts and stack traces across deploys: Sentry (free developer tier), a self-hosted
  GlitchTip (Sentry-compatible), or error alerts in Better Stack's log service. Each sends data to
  another service: update the privacy policy and the CSP (`CSP_CONNECT_EXTRA`) before adding one.

## 5. Deleting one player's data

The privacy policy says requests are completed within 30 days.

- **Live server (preferred):** admin page, Settings, "Delete player data". It shows the counts first.
- **Script (server stopped):** `node tools/privacy/erase.mjs <id> [--yes]` (dry run without `--yes`).

`<id>` is a friend code, a device id or a `usr_` analytics id (support messages show the latter). A
device id and a `usr_` id are only linked when the player turned notifications on; otherwise run both
if you have both. Removed: visit record and daily entries, push subscriptions, friend profile and
links, weekly boards and runner board, invite reward, recovery code, synced progress, blocks, reports
by and about the player, mute or rename, and support messages sent from that `usr_` id.

Not removed: anonymous totals; names inside game rooms that are still open (they expire); copies in
backups (the workflow's expire after 14 days; delete your own older files, and repeat the deletion
after any restore). Run the script with the server's `RECOVERY_PEPPER`, or reports the player filed
are not matched.

## 6. Expiry

Runs at start and once a day. Values are days; `0` keeps forever.

| variable | default | removes |
|---|---|---|
| `RETENTION_DAYS` | 0 (off) | visit records of users not seen for this long (changes lifetime totals) |
| `STATS_RETENTION_DAYS` | 400 | daily unique ids and hourly activity |
| `PUSH_RETENTION_DAYS` | 180 | push subscriptions of inactive devices |
| `INVITE_RETENTION_DAYS` | 400 | invite rewards |
| `SUPPORT_RETENTION_DAYS` | 365 | support messages |

Subscriptions the push service reports as gone (404/410) are removed when a send fails.
`POST /api/push/unsubscribe { "endpoint": "..." }` turns broadcast and intro pushes off for one
device; friend and turn alerts have their own switch.

## 7. Launch checklist

- [ ] Paid PostgreSQL plan with daily backups (a free database expires and has none).
- [ ] Web service plan per [SCALING.md section 4](SCALING.md#4-render-what-to-run).
- [ ] One backup taken and restored into a test database.
- [ ] Uptime monitor on `/health` and Render notifications on.
- [ ] Environment variables set on the host (below); no `.env` file or data file in the repository.

| variable | secret | notes |
|---|---|---|
| `DATABASE_URL` | yes | `DB_SSL=verify` (with `DB_SSL_CA` if needed) checks the certificate |
| `ADMIN_PASSWORD` | yes | required in production |
| `VAPID_PRIVATE_KEY` | yes | with `VAPID_PUBLIC_KEY` (not secret); push is off without both; changing them loses subscriptions |
| `RECOVERY_PEPPER` | yes | long random value; changing it breaks every recovery code |
| `GEMINI_API_KEY` | yes | optional |
| `VOICE_TURN_CREDENTIAL` | yes | optional, with `VOICE_TURN_URL` and `VOICE_TURN_USERNAME` |
| `BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE` | yes | GitHub repository secrets, not on the host |
| `ADMIN_PATH` | keep private | admin page address |
| `NODE_ENV=production` | no | |
| `ALLOWED_ORIGINS`, `CSP_CONNECT_EXTRA`, `TRUST_PROXY_HOPS` | no | site origins and proxy settings |
| `LOG_FORMAT=json`, `LOG_LEVEL` | no | |
| `KHELO_BOT_POOL_SIZE`, `KHELO_MAX_SOCKETS` | no | see SCALING.md |
| retention variables | no | section 6 |
