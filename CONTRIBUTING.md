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

1. Create an app at <https://discord.com/developers/applications>. Copy the client id, client secret and bot token into `.env`; `VITE_DISCORD_CLIENT_ID` is the same as the client id.
2. Under **OAuth2**, add the redirect `http://localhost:5173/api/auth/discord/callback`. Website sign-in uses it.
3. Under **Activities**, enable Activities. Under **URL Mappings**, map `/` to your tunnel host (next step), without `https://`.
4. Start a tunnel to the web port with `npm run tunnel` (it needs `cloudflared`) and copy the `*.trycloudflare.com` host into the URL mapping. Quick tunnels get a new host every time they start.
5. Under **Installation**, invite the bot to a test server. Then open a voice channel, start an Activity and pick your app.

Inside Discord only same-origin requests work. If something loads on the website but not in Discord, look for an external URL first.

## Pull requests

1. Branch from `main`: `feat/short-name`, `fix/short-name`.
2. Keep changes focused. Add tests: behavior gets tests, and bug fixes get a test that fails without the fix.
3. Run `npm run check` and `npm test`. For UI changes, check the sizes listed in AGENTS.md and attach phone and desktop screenshots.
4. If you changed `schema.ts`, run `npm run db:generate -w @chessdc/server` and commit the migration. Never edit existing migrations.
5. Use Conventional Commits (`feat: …`, `fix: …`). Fill in the PR template and wait for CI.

## Releasing to the live test instance (maintainers)

The friends' Discord server uses a separate copy, so development can't break their games:

```sh
node scripts/release.mjs C:\dev\chessdc-live   # copies the tree, installs if the lockfile changed, builds
```

Then restart the live server (`npm start` in that folder with `NODE_ENV=production`, `PORT` and `PUBLIC_URL`). It applies new migrations when it starts. If dependencies changed, stop the server before releasing: Windows locks the files in `node_modules`.

## Reporting bugs

Open an issue with:
- what you did and what happened;
- the screen size, and whether it was in Discord (focused view, PiP or mobile) or on the website;
- a screenshot.
