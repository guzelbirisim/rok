# Third-party notices

Rok's own code is licensed under the GNU Affero General Public License v3.0 or later ([LICENSE](LICENSE)). The Rok name and logo are not; see [TRADEMARKS.md](TRADEMARKS.md).

Rok also contains or ships the third-party components below. Each stays under its own license. This page lists them and how we comply.

## Chess engine and rules

| Component | License | Where it runs | How we comply |
| --- | --- | --- | --- |
| [Stockfish](https://stockfishchess.org/) 19 via the [`stockfish`](https://github.com/nmrugg/stockfish.js) npm package (WASM build) | GPL-3.0 | Browser (Web Worker) and server worker pool | Loaded as a separate, unmodified file, never bundled into our JavaScript. `apps/web/scripts/copy-engine.mjs` copies `stockfish-19-lite-single.js`, `.wasm` and the license (`Copying.txt`) from the npm package into `public/engine/`, so the license is served next to the engine at `/engine/Copying.txt`. Corresponding source: [Stockfish](https://github.com/official-stockfish/Stockfish) and the [WASM build](https://github.com/nmrugg/stockfish.js), at the `stockfish` version pinned in `package-lock.json`. Rok itself is AGPL-3.0-or-later, which is compatible with GPL-3.0. |
| [chessops](https://github.com/niklasf/chessops) | GPL-3.0-or-later | Server only: `apps/server/src/modes/bughouse/` and test code in `apps/server/src/chaos/` | Never shipped to browsers. Source is on npm and GitHub; Rok's server source is public under AGPL-3.0-or-later. |
| [chess.js](https://github.com/jhlywa/chess.js) | BSD-2-Clause | Browser and server | License notice kept in the npm package. |
| [react-chessboard](https://github.com/Clariity/react-chessboard) | MIT | Browser | Its built-in piece set is the "Classic" set and the small pieces in pockets. |

## Fonts

| Font | License | Where |
| --- | --- | --- |
| [Bungee](https://github.com/djrrb/Bungee) by David Jonathan Ross | SIL Open Font License 1.1 | Website (via `@fontsource/bungee`) and server images (`apps/server/src/modules/daily/fonts/`, with `OFL.txt` next to the TTF files) |
| [Rubik](https://github.com/googlefonts/rubik) | SIL Open Font License 1.1 | Website (via `@fontsource-variable/rubik`) |

The fonts are unmodified and not sold on their own.

## Images, pieces and sounds

Full details, per-file sources and license texts are in [apps/web/src/assets/CREDITS.md](apps/web/src/assets/CREDITS.md).

| Asset | Author | License |
| --- | --- | --- |
| Illustrations (`illustrations/*.png`, `public/favicon.png`) | [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) | MIT |
| Chessnut pieces | [Alexis Luengas](https://github.com/LexLuengas/chessnut-pieces) | Apache-2.0 |
| Gold and Glow pieces (Chessnut recolors made by `apps/web/scripts/recolor-pieces.mjs`) | Alexis Luengas, recolored for Rok | Apache-2.0 (changes noted in CREDITS.md) |
| Classic pieces | [react-chessboard](https://github.com/Clariity/react-chessboard) | MIT |
| Toy pieces (rhosgfx) | [RhosGFX](https://rhosgfx.itch.io/) | CC0 1.0 |
| Kiwen pieces (kiwen-suwi) | [neverRare](https://github.com/neverRare) | CC BY 4.0, modified (see CREDITS.md) |
| Firi pieces | [James Faure](https://github.com/jfaure/Firi-pieceset) | CC BY 4.0 |
| Fantasy pieces | [Maurizio Monge](https://github.com/maurimo/chess-art) | MIT |
| Sounds (`sounds/*.wav`) | Synthesized for Rok by `apps/web/scripts/synth-sounds.mjs` | CC0 1.0 |
| Chess stickers without the mascot | Drawn for Rok | CC0 1.0 |

Piece sets come from the [lichess](https://github.com/lichess-org/lila/tree/master/public/piece) repository, where the authors and licenses are listed in `COPYING.md`.

## Data

- Daily quest positions come from the [Lichess puzzle database](https://database.lichess.org/#puzzles), CC0.
- The optional endgame tablebase (`TABLEBASE_URL`) is a remote service and is not part of this repository.

## npm dependencies

Production dependencies (everything in `package-lock.json` not marked dev), counted from the lockfile, including platform-specific optional binaries:

| License | Packages |
| --- | --- |
| MIT | 318 |
| Apache-2.0 | 27 |
| ISC | 15 |
| MPL-2.0 | 13 (`@resvg/resvg-js` and its platform binaries) |
| BlueOak-1.0.0 | 6 (`glob`, `minimatch`, `lru-cache` and friends) |
| BSD-3-Clause | 5 |
| BSD-2-Clause | 2 |
| OFL-1.1 | 2 (the fonts above) |
| Unlicense | 2 (`big-integer`, `isbot`) |
| CC-BY-4.0 | 1 (`caniuse-lite`, build data) |
| GPL-3.0 / GPL-3.0-or-later | 2 (`stockfish`, `chessops`, above) |
| FSL-1.1-Apache-2.0 | 1 (`sentry` CLI, pulled in by `@sentry/node` for build-time source map upload; unused, and removed from the production image by the `Dockerfile`) |
| 0BSD | 1 (`tslib`) |

Notes:

- MPL-2.0 (`@resvg/resvg-js`, server only) is used unmodified; its source is on npm and GitHub.
- The web bundle contains no GPL code. Only the Stockfish worker file, served separately, is GPL.
- Each npm package keeps its own license file in `node_modules`, and the production image ships the server's `node_modules` with them.

To regenerate the table:

```sh
node -e 'const p=require("./package-lock.json").packages,c={};for(const[k,v]of Object.entries(p))if(k.includes("node_modules/")&&!v.dev&&!v.link)c[v.license||"UNKNOWN"]=(c[v.license||"UNKNOWN"]||0)+1;console.table(c)'
```
