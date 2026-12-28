# Rok

![Rok](assets/discord/rok-cover-1024x576.png)

Playful chess for a group of friends. Rok runs as a **Discord Activity**, so you can play right inside a voice channel, and as a regular **website**, from the same code. It is built for mixed groups: party modes for when you're more than two, and plenty of help for people new to chess.

- **Play on the web:** <https://rok.guzelbirisim.com>
- **Add to Discord:** [install Rok](https://discord.com/oauth2/authorize?client_id=1578043793284927570), then start it from the Activities button in a voice channel.
- **Community:** [join our Discord server](https://discord.gg/UbN5SrDpFk) for questions, ideas and games.

## Features

- **Play a friend**: challenges, open tables, rematches, spectators, undo requests and premoves.
- **Party modes**: 4 Player Chess (free-for-all for 3 or 4 players, or 2v2 Teams), Bughouse, Hand and brain.
- **Tournaments**: Arena (play as many games as you can, with streak bonuses) and Round robin (everyone plays everyone).
- **Daily quest**: everyone gets the same winning position and has to checkmate Stockfish from it, with stars for accurate play. The first run counts, then you can practice it (and any past quest) as often as you like, with a leaderboard and a share card.
- **Ratings**: rated Classic games give everyone a Bullet, Blitz and Rapid rating, with a graph on your profile and a leaderboard.
- **Play the computer**: 8 levels, then a game review with accuracy, move types from brilliant to blunder, a game rating and an eval graph.
- **Your games**: replays, sharing, profiles and chess.com import.
- **Beginner friendly**: "How to play" guides for every mode, "?" hints, and chess words you can tap for a definition.
- **Languages**: English and Turkish, with more on the way.

## Tech stack

TypeScript everywhere. Fastify and tRPC (HTTP and WebSocket) on SQLite with Drizzle. React 19, TanStack Router and Query, Tailwind v4 and Radix. Lingui for translations. Stockfish 19 (WASM) in the browser and in a server worker pool. Biome and Vitest.

## Quick start

You need Node 26 and npm 11.

```sh
npm ci                       # .npmrc turns off dependency install scripts; prebuilt binaries are included
cp .env.example .env         # website-only dev: placeholders for the Discord values, uncomment DEV_LOGIN=1
npm run dev                  # API on PORT (3001), web on WEB_PORT (5173)
```

Open <http://localhost:5173/api/dev/login?id=dev-alice&name=Alice&returnTo=/> to sign in as a test user. Use a second browser profile as `dev-bob` to play against yourself.

To run it inside Discord with your own Discord app, see [CONTRIBUTING.md](CONTRIBUTING.md#running-inside-discord).

## Project layout

```text
apps/server       Fastify + tRPC API, game sessions, modes, Discord integration, SQLite
apps/web          React website and Discord Activity
packages/shared   contracts shared by server and web (zod schemas, view types, constants)
packages/rules    pure chess rules for the custom modes, no I/O
assets/discord    store and Discord art (brand assets, not open source)
docs              design notes and operations docs
```

## Contributing

Contributions are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), then:

- [AGENTS.md](AGENTS.md): conventions, commands and recipes, for people and AI coding agents alike.
- [ARCHITECTURE.md](ARCHITECTURE.md): the stack and how the pieces fit.
- [apps/web/src/ui/README.md](apps/web/src/ui/README.md): the design system.
- [apps/web/src/features/modes/README.md](apps/web/src/features/modes/README.md): how game modes plug in.

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md). Found a security problem? Report it privately as described in [SECURITY.md](SECURITY.md).

## License and trademarks

Rok's code is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE). You can use, change and share it; if you run a modified version as a service, you must offer its source code to your users under the same license.

The Rok name, the rook mascot logo and the store art are **not** covered by that license. Forks must use their own name and logo. See [TRADEMARKS.md](TRADEMARKS.md).

## Credits

- Chess engine: [Stockfish](https://stockfishchess.org/) (GPL-3.0), loaded as a separate worker file.
- Bughouse rules on the server: [chessops](https://github.com/niklasf/chessops) (GPL-3.0), server only.
- Illustrations: Microsoft [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT).
- Piece sets: Chessnut (Apache-2.0), react-chessboard (MIT), RhosGFX (CC0), kiwen-suwi and Firi (CC BY 4.0), Fantasy (MIT).
- Fonts: Bungee and Rubik (SIL OFL 1.1).
- Daily quest positions come from the Lichess puzzle database (CC0).

Everything third-party, with licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [apps/web/src/assets/CREDITS.md](apps/web/src/assets/CREDITS.md).
