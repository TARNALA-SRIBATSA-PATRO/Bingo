# Scaling and stability

How many players one Khel Mandi server holds, what protects it when too many arrive, what Render
plan to run for 100 / 1,000 / 10,000 players, and what is still open. Numbers come from
`tools/loadtest/loadtest.mjs` (results in `tools/loadtest/results/`).

## 1. How it was measured

```
node tools/loadtest/loadtest.mjs --spawn --procs 4 --users 300 --duration 60 --ramp 15
node tools/loadtest/summarize.mjs tools/loadtest/results/after-300.json
```

`--spawn` starts `server/index.js` on 127.0.0.1:6450 with `NODE_ENV=production`, a temporary data
folder, no database and no Gemini key, and stops it afterwards. Users come from many addresses through
`X-Forwarded-For` (3 per address, as behind Render's proxy). Every user opens the hub endpoints
(version, announcement, event, heartbeat), connects one websocket, then:

| share | role | what it does |
|---|---|---|
| 45% | quick | quick match in tictactoe / connect4 / reversi / mancala / dots (mostly human vs human), a move every 0.3-1.5 s, chat now and then, queue again after each game |
| 15% | bots | room of connect4 / reversi / chess / ludo filled with bots (bot worker pool), rematch |
| 20% | bingo | pairs: create + join, cards, start, numbers called in turn, chat, new room each round |
| 20% | idle | connected, silent (phones in pockets) |

Half-way, a **reconnect storm** drops 30% of sockets at once; they reconnect at once and rejoin
their seats. Server numbers (CPU of one core incl. bot workers, RSS, heap, event-loop delay p99, bot
queue) are sampled every 5 s from `/api/admin/health`.

**Caveat.** The test machine (i7-1355U laptop, 12 threads, 16 GB) was shared with other build agents
running at 60-100% CPU, and the load generator runs on the same machine (4 processes). Absolute
latencies are pessimistic and noisy; the baseline runs were under heavier contention than the later
ones, so part of the before/after gap is noise. 1,000 simulated users was not run: it would not fit
the RAM left on the shared machine (cap used: 500 clients, under 1 GB extra RAM in total).

## 2. Results

Latency is the round trip of an acknowledged socket event as the client sees it (ms).

| run | sockets | g:move p50 / p99 | Bingo call p99 | connect p50 / p99 | storm resync p50 | lag p99 (worst 5 s) | CPU avg / max | RSS start / max |
|---|---|---|---|---|---|---|---|---|
| before, 100 | 100 | 5.5 / 2273 | 2601 | 5 / 611 | 36 | 2233 | 18% / 39% | 85 / 209 MB |
| after, 100 | 100 | 1.9 / 73 | 63 | 7 / 93 | 110 | 166 | 17% / 31% | 97 / 179 MB |
| before, 300 | 300 | 1.6 / 323 | 361 | 10 / 680 | 39 | 444 | 54% / 69% | 97 / 246 MB |
| after, 300, 1 bot worker | 300 | 1.4 / 56 | 54 | 4 / 72 | 70 | 131 | 41% / 67% | 90 / 186 MB |
| after, 300, 4 bot workers | 300 | 1.4 / 54 | 134 | 4 / 369 | 312 | 111 | 55% / 75% | 100 / 235 MB |
| before, 500 | 500 | 2.0 / 1070 | 1256 | 664 / 3541 | 3390 | 964 | 55% / 90% | 87 / 310 MB |
| after, 500, 1 bot worker | 500 | 1.6 / 115 | 64 | 4 / 395 | 387 | 169 | 57% / 88% | 100 / 247 MB |
| cap 300, 500 arrive | 331 | 2.1 / 745 | 674 | refused: 169 | 111 | 692 | 43% / 56% | 100 / 213 MB |
| after, soak 200, 6 min, 1 bot worker | 200 | 1.4 / 103 (15k moves) | | | | 109 | 19% / 31% | 101 / 250 MB |

- No crash, no `[CRITICAL]` log line, no bot timeouts in any run; one bot fallback (easy move) at 500.
- Errors seen are only the generator's own (`offline`: a move attempted while its socket was being
  dropped by the storm).
- **Cap run:** with `KHELO_MAX_SOCKETS=300`, 169 of 500 arrivals were refused at the handshake
  ("server busy"); everyone already playing kept playing. The cap is soft during a burst (331 peak)
  because handshakes in flight are counted when they complete. Real clients retry by themselves.
- **Memory:** about 90-100 MB with every game module loaded and no players, plus about 0.3 MB per
  connected player, plus about 15 MB per bot worker. Over the 6-minute soak (629 games, 40 Bingo rounds, 5,178 bot moves) the heap moved in a sawtooth between 54 and 117 MB and settled at 64-79 MB after each major collection, RSS 180-250 MB, with no upward trend: no leak seen. (A 10-minute soak was cut to 6 to fit the shared machine.)
- **Where the time goes** (CPU profile at 100 users): the main thread is ~70% idle. The biggest costs
  were per-request file-system lookups for API calls in `express.static` and an `Intl.DateTimeFormat`
  built on every heartbeat; both fixed. Connecting 500 sockets in a burst takes ~2.4 s and is not
  CPU-bound.

## 3. What was fixed

| area | change | where |
|---|---|---|
| socket caps | Handshake guard: process cap `KHELO_MAX_SOCKETS` (3000), per-address cap `KHELO_MAX_SOCKETS_PER_IP` (200, carrier NAT shares addresses), refuse while the event loop p99 is over `KHELO_SHED_LAG_MS` (1000) and while restarting. Refusal happens in engine.io `allowRequest`, so socket.io-client retries by itself with backoff (a middleware refusal would not be retried). | `server/runtime.js`, `index.js` |
| HTTP limits | Public `/api/*` budget per address, `KHELO_API_PER_MIN` (600/min), 429 + `Retry-After`. Admin API (own lockout) and `/api/version` are exempt. | `runtime.js`, `index.js` |
| graceful shutdown | SIGTERM/SIGINT: refuse new sockets, `/health` answers 503, emit `server:restarting`, flush game stats + Bingo snapshot + store, close sockets (clients see "transport close" and reconnect), stop bot workers, exit 0; hard limit `KHELO_SHUTDOWN_GRACE_MS` (8000). Before: flush and `process.exit` with no client notice and game stats lost. | `runtime.js`, `index.js` |
| client reconnect | Unlimited attempts, 1-10 s exponential backoff with ±50% jitter (was 25 attempts, max 5 s, so a deploy made every phone return in the same seconds), manual jittered retry after a refusal socket.io does not retry, "reconnecting" state on `server:restarting`. Seat rejoin was already in place. | `client/src/context/SocketContext.jsx` |
| store writes | The analytics store is written whole and synchronously (JSON, pretty) every 3 s while dirty. Measured: 10k users 34 ms, 50k users 0.5 s, 200k users 3.5 s per write, so at 50k users the loop would be blocked ~17% of the time. Now the next write waits at least 20× the last write's duration (≤5% of the loop), 3 s while small, 5 min at most. | `analyticsStore.js` |
| heartbeat cost | One cached IST hour formatter instead of a new `Intl.DateTimeFormat` per heartbeat. | `analyticsStore.js` |
| static files | API requests skip `express.static` (one file-system lookup each before). Only `dist/assets` (hashed) is `immutable, 1y`; other unhashed files (robots.txt, sitemap, sounds, icons) 1 day. index/manifest/sw/version stay no-cache. | `index.js` |
| bot pool size | Default worker count is memory-aware: 1 worker when the container limit (`process.constrainedMemory()`) is ≤1 GB, 2 when ≤2 GB (containers report the host's CPU count). `KHELO_BOT_POOL_SIZE` overrides. | `botPool.js` |
| database | `DB_SSL` (`require` default = as before, `verify` checks the certificate against system CAs or `DB_SSL_CA`, `off`), `DB_POOL_MAX` (5, was 10), `statement_timeout` 30 s and client `query_timeout` 40 s (`DB_STATEMENT_TIMEOUT_MS`, `DB_QUERY_TIMEOUT_MS`), `application_name`. `sslmode=` in `DATABASE_URL` still wins. | `db.js` |
| logs | `LOG_LEVEL` (debug/info/warn/error) and `LOG_FORMAT=json` (one JSON object per line: t, level, msg) for every module's console output. Default unchanged (plain text, info). | `runtime.js`, `index.js` |
| health | `/api/admin/health` now has `runtime`: CPU %, event-loop delay p50/p99/max over 5 s, overload flag, socket guard counts and refusals. Refusals and 429s also show in the admin counters (`socket-refused-*`, `limit-http-api`). | `index.js` |

Already in place and checked: per-socket packet limit (30/s), per-event limits for moves (8/s),
chat (5 per 5 s), bot results, rooms per address (30) and in all (4000); 64 KB socket packet limit,
256 KB JSON body limit; payload validation in every handler (plain object, ids by regex, move ≤2 KB);
handler errors become error replies; bot pool queue cap (64 per worker), 2 s compute timeout with an
easy-move fallback on the main thread, crash restart and fall back to main thread after 10 crashes a
minute; idle room sweep (2 h); chat is not stored on the server; error reporting from clients is
grouped and capped (`clientErrors.js`); `uncaughtException`/`unhandledRejection` are logged and the
server keeps serving (each socket handler is already wrapped, so an escaped error is rare; if one ever
corrupts state, the admin can restart, and the Bingo snapshot restores rooms).

Tests: `server/test/runtime.test.mjs` covers the per-address cap, refusal while overloaded, a refused
client retrying on its own, the HTTP budget (429 + Retry-After), the monitor, the shutdown order
(flush → close → exit 0, "transport close" so clients reconnect, no new sockets after) and the limits
on the real server.

## 4. Render: what to run

**Can the free web service and free database handle it?** For a soft launch, yes, with limits:

- **Free web service** (512 MB, ~0.1 CPU, sleeps after 15 min without traffic). Memory is not the
  problem: 500 players peaked at 247 MB with one bot worker, and about 450 MB would be reached around
  1,000+ connected players. **CPU is**: 500 active players used ~57% of one fast laptop core
  (incl. bots), so 0.1 CPU is roughly **40-80 players actively playing** before moves slow down
  (more if most are idle in the hub). Other free-tier costs: the first visitor after sleep waits
  30-60 s; every sleep/deploy loses running non-Bingo game rooms (only Bingo rooms are snapshotted);
  the local disk is wiped on every restart, so without `DATABASE_URL` all analytics are lost.
  Set `KHELO_BOT_POOL_SIZE=1` (automatic when the container limit is detected).
- **Free Postgres** is fine for the current key-value store at today's size, but: it has a small
  storage cap and Render expires free databases after a fixed period (check the current terms; it
  has been 30 days), and there are no backups. Do not keep real player data only there.

| concurrent players | plan | settings | expected |
|---|---|---|---|
| ~100 | Starter (512 MB, 0.5 CPU) or Standard | `KHELO_BOT_POOL_SIZE=1` | comfortable; no sleep; p99 moves well under 100 ms |
| ~1,000 | Pro (4 GB, 2 CPU) — one instance | `KHELO_BOT_POOL_SIZE=1` or `2`, `KHELO_MAX_SOCKETS=2500` | ~1 core for the main loop, the second for bots; memory ~400 MB. Paid Postgres with backups. |
| ~10,000 | several instances (section 5) | Redis, room routing | one Node process tops out around 2-3k active players (single main thread); needs the multi-instance work below |

Always: a paid Postgres plan with daily backups once real players arrive; health check path `/health`;
`TRUST_PROXY_HOPS=1` (default) behind Render.

## 5. More than one instance (not enabled)

Not implemented behind a flag, because it is not low-risk: every room lives in the memory of the
process that created it (`rooms` in `index.js`, `gameRooms.js`), so adding the socket.io Redis
adapter alone would let two players of one room land on different instances that each think the
room does not exist. What is needed:

1. **Room ownership and routing.** Room code → owning instance in Redis; a client that opens a room
   must reach that instance. Render web services have no sticky sessions or custom routing, so
   either one instance per region with a lobby that redirects to `wss://<instance>`, or move to a
   host with a configurable load balancer (Fly.io, a VM + nginx with consistent hashing on the room
   code), or keep room state in Redis and make every instance able to serve any room (largest rewrite).
2. **socket.io Redis adapter** (`@socket.io/redis-adapter` or the streams adapter) for broadcasts
   that cross instances (friends presence, invites, admin notices); connection-state recovery then
   needs the streams adapter.
3. **Shared quick-match queue** in Redis (one queue per game + language), with one matcher.
4. **Shared state now in memory:** admin sessions, rate-limit counters, friends presence,
   seasonal-event planner, push scheduler (must run on one instance only: leader lock in Redis or
   Postgres advisory lock), analytics counters (atomic increments in Postgres/Redis instead of a
   whole-store rewrite).
5. **Push subscriptions** and every store key in Postgres rows, not one JSON per key.
6. Rolling deploys keep working: each instance drains on SIGTERM as now.

## 6. Database design for Wave 2 (leaderboards, ratings, replays, clubs)

Today all data is one table `bingo_store(key, data jsonb)`, and each key is rewritten whole. That is
fine for small settings, not for per-player data (the `users` key would be 17 MB at 50k players,
rewritten on every flush). New features should use real tables:

```sql
CREATE TABLE schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE players (
  id text PRIMARY KEY,              -- install / account id
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ratings (               -- one row per player per game
  player_id text NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game_id text NOT NULL,
  rating integer NOT NULL DEFAULT 1200,
  deviation integer NOT NULL DEFAULT 350,   -- Glicko RD, optional
  games integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, game_id)
);
CREATE INDEX ratings_board ON ratings (game_id, rating DESC);

CREATE TABLE matches (
  id bigserial PRIMARY KEY,
  game_id text NOT NULL,
  mode text NOT NULL,               -- quick | friends | bot
  room_code text,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  result jsonb
);
CREATE INDEX matches_game_time ON matches (game_id, ended_at DESC);

CREATE TABLE match_players (
  match_id bigint NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  seat smallint NOT NULL,
  outcome text,                     -- win | loss | draw | left
  rating_before integer, rating_after integer,
  PRIMARY KEY (match_id, seat)
);
CREATE INDEX match_players_player ON match_players (player_id, match_id DESC);

CREATE TABLE replays (               -- moves only, compressed; kept 30 days
  match_id bigint PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  moves bytea NOT NULL,             -- gzip(JSON of moves) <= ~50 KB
  expires_at timestamptz NOT NULL
);
CREATE INDEX replays_expiry ON replays (expires_at);

CREATE TABLE leaderboard_daily (     -- precomputed, for "today" / "this week" boards
  game_id text NOT NULL, day date NOT NULL, player_id text NOT NULL,
  score integer NOT NULL,
  PRIMARY KEY (game_id, day, player_id)
);
CREATE INDEX leaderboard_daily_top ON leaderboard_daily (game_id, day, score DESC);

CREATE TABLE clubs (
  id bigserial PRIMARY KEY, name text NOT NULL, owner_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE club_members (
  club_id bigint NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  role text NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (club_id, player_id)
);
CREATE INDEX club_members_player ON club_members (player_id);
```

Rules for the agents adding these: migrations as numbered SQL files applied at boot inside a
transaction under `pg_advisory_lock`; parameterised queries only; write match results once at game
end (never per move), batched if many; read leaderboards from the index with `LIMIT`, cached 30-60 s
in memory; a daily job deletes expired replays and old daily rows; the file-system mode (no
`DATABASE_URL`) must keep working, so keep the in-memory fallback small and bounded.

## 7. Other concerns, by priority

**P0 (before real growth)**
- **Paid Postgres with backups**, or at least a nightly `pg_dump` to storage you own. Free DB expires
  and has no backup; the admin "backup export" is manual.
- **Analytics `users` map grows forever** and is rewritten whole (file + database) on each flush.
  Move per-user records to a `players` table (section 6) or set a retention (e.g. drop users not seen
  for 180 days) — an owner decision because it changes lifetime totals.
- **Monitoring and alerts:** an uptime check on `/health` (Render's, UptimeRobot or Better Stack),
  an alert when `/api/admin/health` shows `runtime.lagP99Ms` > 500 or RSS > 400 MB, and log search
  with `LOG_FORMAT=json`.

**P1**
- **Game rooms on restart/deploy:** done. Every game room is snapshotted to the store key
  `game_rooms` (every `KHELO_ROOM_SNAPSHOT_MS`, 5 s, while rooms change, and on graceful shutdown)
  and restored before the first event (server/gameSnapshot.js). A room whose game's rules changed in
  the deploy (fingerprint of the game folder and the kits it imports, or `rules.stateVersion`) is
  dropped and its players hear `room-updated`. Turn timeouts wait `KHELO_RESUME_GRACE_MS` (20 s)
  after a restore; seats get `KHELO_RESTORE_AWAY_MS` (60 s) extra to come back.
- **Content-Security-Policy:** done (server/security.js `createCsp`): `default-src 'self'`, inline
  scripts of the built index.html allowed by hash, `style-src 'self' 'unsafe-inline'` plus Google
  Fonts, `connect-src 'self'` and ws/wss to the page's own host, `object-src 'none'`,
  `frame-ancestors 'self'`. `Cross-Origin-Opener-Policy: same-origin` is set; `X-XSS-Protection` is
  gone. Extra connect origins (a TURN or API host): `CSP_CONNECT_EXTRA`.
- **Admin auth:** done: the password compare is constant time (`safeEqual`, SHA-256 digests and
  `timingSafeEqual`); tokens are read from the `x-admin-token` header or the `khelo_admin` cookie,
  never from `?token=`. Sessions are still in memory (a restart logs the admin out). Consider a
  second factor or an IP allow-list for the admin API.
- **Socket.io and API CORS:** done: only the page's own host, `ALLOWED_ORIGINS` and (outside
  production) localhost may open sockets; other origins are refused at the handshake.
- **Secrets are environment-only:** no default admin password or VAPID key in source.

  | Variable | Needed | Without it |
  |---|---|---|
  | `ADMIN_PASSWORD` | production | Admin sign-in is off (unless a password was set from the admin page earlier). Dev prints a throwaway one at start. |
  | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | production, for push | Push is off. Dev uses throwaway keys per run. Make a pair with `npx web-push generate-vapid-keys`. |
  | `ALLOWED_ORIGINS` | only for other front-end hosts | Comma-separated origins, e.g. `https://khelo.example`. |
  | `CSP_CONNECT_EXTRA` | optional | Space-separated extra `connect-src` sources. |

  The VAPID pair that used to be in source is public now: generate a new pair for production.
  Existing push subscriptions were made with the old public key and stop working until each device
  subscribes again with the new key.
- **Abuse in chat and names:** masking exists (`moderation.js`, `names.js`) and chat is rate limited;
  add per-device mute escalation and report counts in the admin page.
- **CDN:** put Render's static assets behind Cloudflare (free) for `/assets/*` (immutable) to cut
  bandwidth and latency; keep `/socket.io/` and `/api/` uncached.

**P2**
- **Service worker and rolling deploys:** the update flow (version.json + SKIP_WAITING) is right;
  keep old hashed assets for one release so a tab on the old bundle can still lazy-load chunks
  during the switch (Render replaces `dist` at once, so an old tab may 404 a chunk: catch chunk-load
  errors and reload).
- **Data privacy and retention:** a written policy for what is kept (device ids, user agents, chat is
  not stored, client errors 7 days, admin events capped), a delete-my-data path, and retention jobs.
- **Error reporting** exists (`clientErrors.js`, grouped, capped per address and per hour, admin page);
  server-side errors go to admin events and logs. An external tracker (Sentry free tier) would add
  alerts and stack grouping across deploys.
