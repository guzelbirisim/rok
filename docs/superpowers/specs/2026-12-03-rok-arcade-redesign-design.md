# Rok arcade redesign

- Date: 2026-12-03
- Status: design approved on the canvas, spec awaiting review
- Design canvas: https://claude.ai/artifact/Jousvn5iTqjpbUQAt8Zn4f (page "Launch" is in scope; page "Later: learning" is not)

## Summary

The web app gets a new look ("Arcade") and a new structure built around the daily challenge, which becomes a **daily quest**: one position for the whole server, beat the bot within 60 moves, earn 1 to 3 stars, keep a streak. Everything else (friend modes, bots, tournaments, history, review) is restyled to match, and the game review is rebuilt so it explains mistakes and lets players retry them.

The app is called **Rok** in everything players see. Update (2026-12-04): the repo (`guzelbirisim/rok`), the package names (`@rok/*`) and player-facing copy were renamed to Rok before part 1; persisted ids (localStorage keys and the database file) keep their `chessdc` prefix so existing sessions and data survive.

## Goals

- The daily quest is the first thing a player sees and the main reason to open the activity every day.
- One consistent visual system (Arcade) across every screen, desktop, phone and picture-in-picture.
- Reviews say *why* a move was bad and let the player practice it.
- Keep every existing rule: 360px phones, Discord focused view (about 1030x583) and PiP (about 400x225), no CDNs, first load around 500 kB of JS, nothing GPL in the web bundle.

## Non-goals

- The Learn and Advanced training areas (canvas page "Later: learning"). They need lessons, a puzzle library and master games, and get their own specs later.
- Renaming persisted ids (localStorage keys, the database file).
- New game modes or rule changes.

## The build, in four parts

The redesign is too big for one plan. It is split into four parts, built in order, each with its own implementation plan. Each part ships on its own and leaves the app working.

| Part | What it delivers | Depends on |
|---|---|---|
| 1. Arcade foundation | Tokens, fonts, logo, new shell and menu, the restyled board with Chessnut pieces, the shared Arcade components, motion utilities. Existing screens pick up the new look through the shared tokens. | nothing |
| 2. Daily quest | Stars, move-quality tiles, server streak, weekly leaderboard, results hidden until you finish, the six quest screens, PiP, the channel recap image, new sounds. | 1 |
| 3. Review rebuild | Game report, step-through with explanations, explore mode, retry your mistakes, move timeline. | 1 (and the move classifier moved in part 2) |
| 4. Restyle the rest | Play lobby, waiting room, live game, bot picker and bot game with hints, the four friend modes, You, leaderboard, history, settings, tournaments, arena, and the empty and error states. | 1 |

Every part is responsible for its own phone and PiP layouts and its own empty, loading and error states, as drawn on the canvas. They are not left for later.

This document details **part 1**, the one planned next, and fixes the decisions parts 2 to 4 rely on. Parts 2 to 4 get a short spec each before their plan.

## Part 1: Arcade foundation

### Visual tokens

`apps/web/src/app/theme.css` keeps its semantic token names (`--background`, `--card`, `--primary` and so on), so every existing component restyles without code changes. Only the values change, and the candy and per-mode palettes are replaced.

| Token | Value | Use |
|---|---|---|
| `--background` | `#160c31` with a faint 48px grid | page |
| `--card` / panel | `#24154d` | panels, cards |
| `--ink` (new) | `#0b0520` | 3px outlines and the solid bottom edges of chunky elements |
| `--foreground` | `#ffffff` | text |
| `--muted-foreground` | `#b9add9` | secondary text (7:1 on the panel color) |
| `--primary` | lime `#b8ff3c`, edge `#5f9b05` | main actions |
| `--accent` | cyan `#3ce0ff` | section labels, selection |
| `--warning` | orange `#ff7a1a` | streak, mistakes |
| `--destructive` | `#ff3b6b` | blunders, resign |
| `--star` (new) | `#ffe14d` | stars |
| `--pink` (new) | `#ff4fd8` | live, bot health |

Shape: panels have a 3px ink border, 18px radius and a 6px solid ink bottom edge. Buttons use the existing `press-3d` utility with the ink edge and sink on press.

Mode accents (`--mode-*`) are remapped to the six Arcade colors so mode tiles keep distinct colors.

### Type

- **Bungee** for titles and big numbers, 18px and up only.
- **Rubik** (variable) for everything else. Labels under 18px use Rubik 800 in uppercase with 0.04em tracking.
- Both are self-hosted through Fontsource, like Fredoka and Nunito today, which they replace. The Fontsource packages are MIT and the fonts are OFL, the same as the current fonts. Load only the Latin subset. Bungee has one weight.

### Logo

A chunky lime rook with cyan eyes and an ink outline, matching the bot faces. It's an inline SVG component `RokLogo` in `src/app/shell/`, used in the menu bar, the phone header and the splash screen. It replaces the pawn `Logo` and its illustration.

### Shell and menu

- Wide screens (`md` and up) get a **top bar**: logo and "ROK" wordmark on the left, the main menu in the center, and on the right a profile and streak chip (avatar, flame, streak count). The left rail is removed, which gives the board more width in Discord's focused view.
- Phones keep a **bottom tab bar** with the same items. Game screens (live sessions, the quest while playing, review) hide it, as the canvas shows.
- Menu items at launch: **Quest** (`/daily`), **Play** (`/play`), **You** (`/profile`). The **Learn** item is added with the Learn project. Games history, the leaderboard and settings are reached from You.
- `/` redirects to `/daily`. `HomeHub` is retired; its mode tiles already exist in the Play lobby.
- The streak chip reads `daily.today` through a small lazily loaded component, so the shell's first load does not grow (no runtime import of `@rok/shared` in the shell, per the bundle rules).
- PiP keeps hiding all chrome.

### Board

- Board colors move to the Arcade set: **Grape candy** (default: `#f1ecff` / `#9c87f0`), **Neon night** and **Mint toy**, as drawn on the canvas board-colors screen. Each theme defines light, dark, last move, selection, the move-dot color and the frame colors.
- Squares get a 7% bottom inner shadow (the tile look). Last move and selection are drawn as overlays on top of the square color.
- `Board8` gets the chunky **bezel**: a frame in the theme's frame color with a 4px ink border and a solid bottom edge, with coordinates printed on the frame instead of over the squares. The `board-fit` sizing and `reserve` logic stay as they are; the frame's padding is included in the measurement.
- **Pieces**: a new setting `pieceSet` with `'chessnut'` (default) and `'classic'` (today's react-chessboard set). The Chessnut SVGs (12 files, Apache 2.0, by Alexis Luengas) are bundled under `src/assets/pieces/chessnut/` and passed through react-chessboard's `pieces` option. The promotion dialog uses the same set. Credit goes in `src/assets/CREDITS.md` together with the Apache license text.
- The settings store moves to version 2. All old `boardTheme` values (`mint`, `ocean`, `candy`, `grape`) map to the new default, `grape`, because none of the old colors survive. Unknown values fall back to the defaults, as `sanitize` does today.
- The server-side share images (`modules/share/board-image.ts`) switch to the Grape colors so shared images match the app. They keep their current pieces, because the server set is generated from react-chessboard.

### Shared Arcade components

These go in `src/ui/kit/` and are documented in `src/ui/README.md`. Existing primitives are restyled in place rather than duplicated (one way to do each thing).

| Component | Purpose |
|---|---|
| `Button` (restyled) | variants `primary` (lime), `secondary` (panel), `quiet` (outlined), `danger`; ink edge, sinks on press |
| `Panel` | the Arcade card: border, radius, ink bottom edge, optional `glow` color ring |
| `Chip` | small uppercase label pill, colored by tint |
| `Stars` | 0 to 3 stars, `size`, accessible label "2 of 3 stars" |
| `StreakChip` | flame plus `xN` count; grey at 0 |
| `MoveTiles` | one tile per move colored by quality, **with marks** `·` inaccuracy, `?` mistake, `✕` blunder, so color is never the only signal; optional legend |
| `Meter` | the rounded bar used for the bot health, move budget and progress |
| `Clock` (restyled) | Bungee digits in an ink box; lime when running |

Existing kit pieces (`ModeTile`, `PlayerCard`, `EmptyState`, `Celebration`, `InfoHint`, `HelpSheet`) are restyled with the new tokens. Their props don't change.

### Motion

CSS keyframes added in `theme.css`, following the canvas motion guide:

| Name | Use | Timing |
|---|---|---|
| `star-pop` | a star appears | 280ms, 0→125%→100%; stagger 120ms |
| `streak-bump` | streak increases | 400ms flame grow, number drops in |
| `board-shake` | blunder shown in review | 240ms, 3px |
| `title-slam` | Victory title | 300ms, 140%→100% |

Button press motion already exists in `press-3d`. Piece moves keep react-chessboard's animation (200ms) behind the existing `pieceAnimation` setting. Under `prefers-reduced-motion`, every keyframe becomes a short fade, and confetti (`burstConfetti`) already does nothing.

### Copy

Player-facing "chessdc" becomes "Rok": page titles, the splash screen, the sign-in card, share text (`shareText` in `modules/daily/scoring.ts`), OG titles, and the Discord app display name (changed in the Developer Portal, not in code). Done in the rename before part 1, except the Discord display name. The mode names in AGENTS.md stay the same, except that "Daily challenge" becomes "Daily quest". Update AGENTS.md's naming list and the glossary in the same change so the "same names everywhere" rule still holds.

### Testing and checks

- Unit tests: the settings migration (old theme ids, unknown values, the new `pieceSet` field), the `/` redirect in route access, the menu active-state helper with the new items, and the `MoveTiles` mark mapping.
- `npm run check` and `npm test` pass.
- Browser check of every existing screen at 360x640, 390x780, 1030x583, 1280x720 and 400x225 (AGENTS.md, Verifying UI): nothing overlaps, every board fits without scrolling, and the bezel doesn't push the board out of Discord's focused view.
- Bundle check: `npm run build` and compare the first-load JS with today's (about 500 kB). Fonts and piece SVGs are separate assets and don't count toward the JS budget, but are listed in the PR.
- Contrast: muted text, chips and the tile marks meet 4.5:1 (3:1 for text 24px and up).

### Risks

- **Focused-view height.** The 84px top bar is taller than the current strip. On a 583px-tall window the board loses height. Mitigation: under 640px of height the bar shrinks to 56px (logo only, tabs without labels).
- **Piece readability.** Chessnut pieces are thin at 25px (the four-player board on phones). The four-player board keeps the classic set below 30px squares.
- **Fonts flashing in.** Bungee loads after first paint. Use `font-display: swap` with Rubik as the fallback, so titles never show as invisible text.

## Decisions parts 2 to 4 rely on

Recorded here so part 1 doesn't box them in. Each is confirmed in that part's own spec.

- **Stars**: a win earns 3 stars at 25 moves or fewer, 2 at 40 or fewer, 1 at 60 or fewer. A miss earns 0. This is a pure function in `packages/shared` (`questStars`), used by the server, the web and the share text.
- **Move quality** (classification and accuracy) moves from `apps/web/src/features/review/analysis.ts` to `packages/rules`, unchanged. The browser review keeps using it, and the server uses it to tag daily attempts.
- **Daily tiles are computed on the server.** When an attempt finishes, a background task runs the existing engine pool over the game and stores one quality code per player move on the attempt (a new `quality` text column). Tiles shown to other players and in the recap image therefore can't be faked by a client.
- **Hidden results**: `daily.leaderboard` returns other players' moves, tiles and replays only after the caller has finished that day's quest. Before that it returns names and status only.
- **Server streak**: days in a row on which at least one member of the server won, computed from `dailyAttempts` and `dailyGuildMembers` (no new table).
- **Weekly leaderboard**: stars per player, per server, Monday to Sunday UTC, from the same tables.
- **Explanations** in the review come from a pure helper in `packages/rules` that recognises a small set of patterns (hanging piece, missed mate, fork, pin, back rank) and otherwise falls back to the evaluation swing. No language model.
- **Explore mode** asks the in-browser Stockfish for 2 lines (MultiPV 2). Retry mode reuses the positions the review already analyzed.
- **Discord limits**: an activity cannot message users by itself. The daily recap post and "DM me new quests" go through the app's bot and need the bot's permissions in that server; settings show them off until an admin enables them. "Fill with a bot" for empty seats needs session support for bot seats.
- **Sounds** added in part 2: `star`, `streak` and `oops`, short and quiet (people are on a voice call). They are synthesized like the current set in `scripts/synth-sounds.mjs`.
