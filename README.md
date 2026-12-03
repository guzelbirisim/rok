# chessdc

Playful chess for a group of friends. It runs as a **Discord Activity**, so you can play right inside a voice channel, and as a regular **website**, from the same code.

## What's inside

- **Play a friend**: challenges, open tables, rematches, spectators, undo requests and premoves.
- **Party modes**: 4 Player Chess (free-for-all for 3 or 4 players, or 2v2 Teams), Bughouse, Hand and brain, Vote chess (team against team, or everyone against the computer).
- **Tournaments**: Arena (play as many games as you can, with streak bonuses) and Round robin (everyone plays everyone).
- **Daily challenge**: everyone gets the same winning position and has to beat Stockfish from it in as few moves as possible. One try a day, with a leaderboard and a share card.
- **Play the computer**: 8 levels, then a game review with accuracy, move badges and an eval graph.
- **Your games**: replays, sharing, profiles and chess.com import.
- **Beginner friendly**: "How to play" guides for every mode, "?" hints, and chess words you can tap for a definition.

## Quick start

You need Node 24 and npm 11.

```sh
npm ci                       # add --ignore-scripts if native builds fail; prebuilt binaries are included
cp .env.example .env         # website-only dev: placeholders for the Discord values, DEV_LOGIN=1
npm run dev                  # API on PORT (3001), web on WEB_PORT (5173)
```

Open <http://localhost:5173/api/dev/login?id=dev-alice&name=Alice&returnTo=/> to sign in as a test user. Use a second browser profile as `dev-bob` to play against yourself.

To run it inside Discord, see [CONTRIBUTING.md](CONTRIBUTING.md#running-inside-discord).

## Docs

- [AGENTS.md](AGENTS.md): how to work in this repo (conventions, commands, recipes). Read this before changing code, whether you're a person or an AI agent.
- [ARCHITECTURE.md](ARCHITECTURE.md): the stack and how the pieces fit.
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, Discord testing and the pull request flow.
- [apps/web/src/ui/README.md](apps/web/src/ui/README.md): the design system.
- [apps/web/src/features/modes/README.md](apps/web/src/features/modes/README.md): how game modes plug in.

## Stack

TypeScript everywhere. Fastify and tRPC (HTTP and WebSocket) on SQLite with Drizzle. React 19, TanStack Router and Query, Tailwind v4 and Radix. Stockfish 19 (WASM) in the browser and in a server worker pool. Biome and Vitest.

## Credits and licenses

- Chess engine: [Stockfish](https://stockfishchess.org/) (GPL-3.0), loaded as a separate worker file and credited in the app.
- Bughouse rules on the server: [chessops](https://github.com/niklasf/chessops) (GPL-3.0), server only.
- Illustrations: Microsoft Fluent Emoji (MIT). Sounds and other assets are listed in [apps/web/src/assets/CREDITS.md](apps/web/src/assets/CREDITS.md).
- Daily challenge positions come from the Lichess puzzle database (CC0).
