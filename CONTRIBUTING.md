# Contributing

Thanks for helping. Read [AGENTS.md](AGENTS.md) first; it has the conventions, commands and recipes. This page covers setup and the pull request flow.

## Setup

1. Install Node 26 (`.nvmrc`) and npm 11.
2. Run `npm ci`. The repo's `.npmrc` turns off dependency install scripts; native modules ship prebuilt binaries.
3. Run `cp .env.example .env` and fill it in:
   - **Website only:** put any non-empty placeholder in the three `DISCORD_*` values and `VITE_DISCORD_CLIENT_ID`, generate a `SESSION_SECRET`, and uncomment `DEV_LOGIN=1`. Dev login works only under `npm run dev` with a localhost `PUBLIC_URL`.
   - **Discord too:** see the next section.
4. Run `npm run dev`. The API listens on `PORT` (default 3001) and Vite on `WEB_PORT` (default 5173); Vite proxies `/api` to the API.
5. Sign in without Discord at `http://localhost:5173/api/dev/login?id=dev-alice&name=Alice&returnTo=/`. Use a second browser profile for a second player.

The development database lives in `apps/server/data/` and follows `schema.ts` automatically. Delete the folder to start fresh.

## Running inside Discord

Use your own Discord application so you don't disturb the shared test server.

1. Create an app at <https://discord.com/developers/applications>. Copy the client id, client secret and bot token into `.env`; `VITE_DISCORD_CLIENT_ID` is the same as the client id. The bot token is only used for app-level calls (checking Activity instances, and looking up the name and size of servers Rok is used in, where the bot is installed or the server is public); the bot only needs to join a server that wants Open Arena results posted (`/arena-results`).
2. Under **OAuth2**, add the redirect `http://localhost:5173/api/auth/discord/callback`. Website sign-in uses it.
3. Under **Activities**, enable Activities. Under **URL Mappings**, map `/` to your tunnel host (next step), without `https://`.
4. Start a tunnel to the web port with `npm run tunnel` (it needs `cloudflared`) and copy the `*.trycloudflare.com` host into the URL mapping. Quick tunnels get a new host every time they start.
5. Under **Installation**, turn on Guild Install and User Install with the `applications.commands` scope only (no `bot`), and add the app to a test server or your account. To try `/arena-results` too, which posts as the bot, add the `bot` scope with the View Channels and Send Messages permissions. Then open a voice channel, start an Activity and pick your app.
6. Optional, for the Daily quest card, the next-day summary, Play now! buttons and the `/rok`, `/quest`, `/status`, `/share` and `/arena-results` commands: copy the app's public key (**General Information**) into `DISCORD_PUBLIC_KEY`, restart the API, and set **Interactions Endpoint URL** to `https://<tunnel host>/api/discord/interactions`. Discord checks the URL when you save it, so the server must be running. Then sync the commands (this renames the App Launcher's Launch to `/rok` and switches it to Rok's handler): `node --env-file=.env --import tsx apps/server/scripts/discord-commands.ts` prints the changes, and `--apply` makes them.

Inside Discord only same-origin requests work. If something loads on the website but not in Discord, look for an external URL first.

## Pull requests

1. Branch from `main`: `feat/short-name`, `fix/short-name`.
2. Keep changes focused. Add tests: behavior gets tests, and bug fixes get a test that fails without the fix.
3. Run `npm run check` and `npm test`. For UI changes, check the sizes listed in AGENTS.md and attach phone and desktop screenshots.
4. If you changed `schema.ts`, run `npm run db:generate -w @rok/server` and commit the migration. Never edit existing migrations.
5. Use Conventional Commits (`feat: …`, `fix: …`). Fill in the PR template and wait for CI.

## Contribution terms

By opening a pull request you agree that your contribution is licensed under the project's license (AGPL-3.0-or-later). It gives you no rights to the Rok name or logo; see [TRADEMARKS.md](TRADEMARKS.md).

## Running a local test copy (optional)

To let testers play on your machine while you keep developing, run a separate copy of the tree:

```sh
node scripts/release.mjs <live copy folder>   # copies the tree, installs if the lockfile changed, builds
```

Then restart the copy's server (`npm start` in that folder with `PORT` and `PUBLIC_URL`). `npm start` runs in production mode unless `NODE_ENV` says otherwise; `npm run dev` runs in development. It applies new migrations when it starts. If dependencies changed, stop that server before refreshing it: Windows locks the files in `node_modules`.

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
| `TRUST_PROXY_HOPS` | proxies in front of the server that add to `X-Forwarded-For` (default `1`, the ingress or tunnel; `0` with nothing in front). Rate limits count signed-out callers by the address that many hops back, so set it to the real count: higher lets clients pick their own address, lower counts everyone as the proxy |
| `CHESSCOM_CONTACT` | optional, sent to chess.com's API |
| `TABLEBASE_URL` | optional, e.g. `https://tablebase.lichess.org` for perfect rook ending defense; unset, the engine defends |
| `METRICS_PORT` | optional; Prometheus metrics at `/metrics` on this port, never on the app port. Scrape it inside the cluster and keep it out of the ingress; unset, no metrics endpoint |
| `METRICS_HOST` | optional; interface the metrics port listens on (default `0.0.0.0`; `127.0.0.1` keeps it local) |
| `DRAIN_TOKEN` | optional, secret; when set, `POST /drain` needs `Authorization: Bearer <DRAIN_TOKEN>` |
| `TELEMETRY_STORE` | optional; where raw anonymous client events go: `none` (default, metrics only), `stdout` (one JSON line per event with `"stream":"telemetry"` and a `ts`, for the log shipper to route to a 90-day stream) or `sqlite:/data/telemetry.db` (a separate SQLite file on the data volume, trimmed nightly to 90 days). `apps/server/scripts/telemetry-export.ts` turns a SQLite file into the stdout lines for a one-time move |
| `SENTRY_DSN` | optional, secret; GlitchTip (Sentry protocol) DSN for server error reports, errors only and without ids or request data, tagged with the image's `ROK_VERSION` as release; unset, nothing is reported |
| `ANNOUNCE_RELEASES` | optional; `1` only on the live instance: on start, the bot posts new releases' What's new notes to the official Rok server's #announcements (`dry-run` only logs them). Unset, nothing is posted. See `docs/ops/deploy.md` |

The image already sets `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3001` and `DATA_DIR=/data`. Put the variables above in an env file outside the repo (not your development `.env`: its `DATA_DIR`, `PORT` and `NODE_ENV` would override the image's), then run it with a volume for the database:

```sh
docker run --rm -p 3001:3001 --env-file ../rok.env -v rok-data:/data rok
```

Open `http://localhost:3001`. The database is `chessdc.db` in the `rok-data` volume and survives restarts; migrations run when the container starts. `DEV_LOGIN` doesn't work in the image because it runs in production mode.

Grafana dashboards for these metrics (app health, realtime and engine, product usage, Discord) are in `docs/ops/grafana/`; each asks for a Prometheus datasource on import. `rok-experiments.json` (A/B variants and survey answers) reads the raw telemetry events instead and asks for a Loki datasource.

## Repository settings (maintainers)

Keep these on while the repository is public:

- Actions: require approval for workflows from fork PRs by all outside collaborators. Workflow permissions default to read, and Actions can't create or approve pull requests.
- Ruleset on `main`: pull request required, CI required, code-owner review (`.github/CODEOWNERS`), no force pushes, and no bypass for bots or agents. Agent tokens are fine-grained, without admin or bypass, and can't approve PRs.
- Security: secret scanning with push protection, private vulnerability reporting (SECURITY.md relies on it) and Dependabot alerts.
- A future deploy or publish workflow runs only on `push` or tags, with an `environment:` that has required reviewers and short-lived credentials (OIDC). Never `pull_request_target`.
- AI workflows, if added: `pull_request` only, limited to authors who are owners, members or collaborators, read-only permissions, the model key as the only secret, and changes proposed through pull requests.
- The community server is administered by its own bot, not the production Rok app.

## Issues

Bugs and ideas live in [GitHub Issues](https://github.com/guzelbirisim/rok/issues).

- **Filing:** pick "Bug report" or "Feature request"; the forms ask for what we need (where it happened, mode, screen size, language and the version from Settings > About). Search first, and add a thumbs-up reaction to an existing issue instead of opening a duplicate. Security problems go through the [security policy](https://github.com/guzelbirisim/rok/security/policy), never a public issue.
- **Working on one:** comment before you start so nobody doubles up, and link it from your PR (`Closes #123`). `good first issue` is a good place to begin.

Labels:

| Label | Meaning |
|---|---|
| `type: bug`, `type: feature`, `type: polish`, `type: chore` | broken; new; works but could feel better; upkeep (tooling, assets, docs, infrastructure) |
| `area: …` | the part of Rok: play, teams, chaos, solo, learn, discord, server, web, i18n, ops, community |
| `P0`, `P1`, `P2` | urgent (broken for many players); next in line; nice to have |
| `needs design` | wants a design or preview before code |
| `needs decision` | waiting on a maintainer decision; don't start yet |

Milestones: **Next update** is planned for the next release; **Later** is wanted but not scheduled.
