# Contributing

Thanks for helping. Read [AGENTS.md](AGENTS.md) first; it has the conventions, commands and recipes. This page covers setup and the pull request flow.

## Setup

1. Install Node 24 (`.nvmrc`) and npm 11.
2. Run `npm ci`. If a native build fails (on Windows without Python, for example), use `npm ci --ignore-scripts`: the native modules ship prebuilt binaries.
3. Run `cp .env.example .env` and fill it in:
   - **Website only:** put any non-empty placeholder in the three `DISCORD_*` values and `VITE_DISCORD_CLIENT_ID`, generate a `SESSION_SECRET`, and keep `DEV_LOGIN=1`.
   - **Discord too:** see the next section.
4. Run `npm run dev`. The API listens on `PORT` (default 3001) and Vite on `WEB_PORT` (default 5173); Vite proxies `/api` to the API.
5. Sign in without Discord at `http://localhost:5173/api/dev/login?id=dev-alice&name=Alice&returnTo=/`. Use a second browser profile for a second player.

The development database lives in `apps/server/data/` and follows `schema.ts` automatically. Delete the folder to start fresh.

## Running inside Discord

Use your own Discord application so you don't disturb the shared test server.

1. Create an app at <https://discord.com/developers/applications>. Copy the client id, client secret and bot token into `.env`; `VITE_DISCORD_CLIENT_ID` is the same as the client id. The bot token is only used for app-level calls (checking Activity instances); the bot never joins a server.
2. Under **OAuth2**, add the redirect `http://localhost:5173/api/auth/discord/callback`. Website sign-in uses it.
3. Under **Activities**, enable Activities. Under **URL Mappings**, map `/` to your tunnel host (next step), without `https://`.
4. Start a tunnel to the web port with `npm run tunnel` (it needs `cloudflared`) and copy the `*.trycloudflare.com` host into the URL mapping. Quick tunnels get a new host every time they start.
5. Under **Installation**, turn on Guild Install and User Install with the `applications.commands` scope only (no `bot`), and add the app to a test server or your account. Then open a voice channel, start an Activity and pick your app.
6. Optional, for the Daily quest card, the next-day summary and Play now! buttons: copy the app's public key (**General Information**) into `DISCORD_PUBLIC_KEY`, restart the API, and set **Interactions Endpoint URL** to `https://<tunnel host>/api/discord/interactions`. Discord checks the URL when you save it, so the server must be running. Then switch the Launch command to Rok's handler: `node --env-file=.env --import tsx apps/server/scripts/discord-entry-point.ts --apply`.

Inside Discord only same-origin requests work. If something loads on the website but not in Discord, look for an external URL first.

## Pull requests

1. Branch from `main`: `feat/short-name`, `fix/short-name`.
2. Keep changes focused. Add tests: behavior gets tests, and bug fixes get a test that fails without the fix.
3. Run `npm run check` and `npm test`. For UI changes, check the sizes listed in AGENTS.md and attach phone and desktop screenshots.
4. If you changed `schema.ts`, run `npm run db:generate -w @rok/server` and commit the migration. Never edit existing migrations.
5. Use Conventional Commits (`feat: …`, `fix: …`). Fill in the PR template and wait for CI.

## Releasing to the live test instance (maintainers)

The friends' Discord server uses a separate copy, so development can't break their games:

```sh
node scripts/release.mjs C:\dev\chessdc-live   # copies the tree, installs if the lockfile changed, builds
```

Then restart the live server (`npm start` in that folder with `NODE_ENV=production`, `PORT` and `PUBLIC_URL`). It applies new migrations when it starts. If dependencies changed, stop the server before releasing: Windows locks the files in `node_modules`.

## Running the container image

The `Dockerfile` builds the production image (see "Container image" in ARCHITECTURE.md). Build it with your Discord client id as the build arg; it's public and ends up in the web bundle:

```sh
docker build --build-arg VITE_DISCORD_CLIENT_ID=<client id> -t rok .
```

The server reads these environment variables at runtime:

| Name | Notes |
|---|---|
| `DISCORD_CLIENT_ID` | same as the build arg |
| `DISCORD_CLIENT_SECRET` | secret |
| `DISCORD_BOT_TOKEN` | secret |
| `DISCORD_PUBLIC_KEY` | optional, public; enables `/api/discord/interactions` (the Portal's Interactions Endpoint URL): launch follow-ups (Daily quest card and summary) and Play now! buttons |
| `SESSION_SECRET` | secret, 32+ random characters |
| `PUBLIC_URL` | origin players reach, for example `http://localhost:3001` locally |
| `CHESSCOM_CONTACT` | optional, sent to chess.com's API |
| `TABLEBASE_URL` | optional, e.g. `https://tablebase.lichess.org` for perfect rook ending defense; unset, the engine defends |
| `METRICS_PORT` | optional; Prometheus metrics at `/metrics` on this port (all interfaces), never on the app port. Scrape it inside the cluster and keep it out of the ingress; unset, no metrics endpoint |
| `TELEMETRY_STORE` | optional; where raw anonymous client events go: `none` (default, metrics only), `stdout` (one JSON line per event with `"stream":"telemetry"` and a `ts`, for the log shipper to route to a 90-day stream) or `sqlite:/data/telemetry.db` (a separate SQLite file on the data volume, trimmed nightly to 90 days). `apps/server/scripts/telemetry-export.ts` turns a SQLite file into the stdout lines for a one-time move |
| `SENTRY_DSN` | optional, secret; GlitchTip (Sentry protocol) DSN for server error reports, errors only and without ids or request data, tagged with the image's `ROK_VERSION` as release; unset, nothing is reported |

The image already sets `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3001` and `DATA_DIR=/data`. Put the variables above in an env file outside the repo (not your development `.env`: its `DATA_DIR`, `PORT` and `NODE_ENV` would override the image's), then run it with a volume for the database:

```sh
docker run --rm -p 3001:3001 --env-file ../rok.env -v rok-data:/data rok
```

Open `http://localhost:3001`. The database is `chessdc.db` in the `rok-data` volume and survives restarts; migrations run when the container starts. `DEV_LOGIN` doesn't work in the image because it runs in production mode.

Grafana dashboards for these metrics (app health, realtime and engine, product usage, Discord) are in `docs/ops/grafana/`; each asks for a Prometheus datasource on import. `rok-experiments.json` (A/B variants and survey answers) reads the raw telemetry events instead and asks for a Loki datasource.

## Reporting bugs

Open an issue with:
- what you did and what happened;
- the screen size, and whether it was in Discord (focused view, PiP or mobile) or on the website;
- a screenshot.
