# Rok: Mini boards, Watch all, and Simul

Status: agreed with the user on 2026-12-04. The reference is TETR.IO: while you play or watch, the other players' boards are shown small around the main one, and you can follow everything at once.

Three features share one building block, a cheap mini board fed by a light room feed.

## 1. Building blocks

### MiniBoard (web)
- `apps/web/src/boards/MiniBoard.tsx`: a static board for a FEN. It uses a CSS grid or SVG with the app's piece images, and the last move tinted.
  - Optional props: names, clocks, result badge, a "your turn" glow, and `onSelect`.
  - No react-chessboard, no chess.js, no sounds, no ResizeObserver per instance. Size comes from the parent (`width: 100%`, square).
- It must render 12 at once without jank.
- **Bughouse:** two MiniBoards side by side.
- **4 Player Chess:** a simplified 14x14 mini, or a card with names and status if that's too costly. Decide while building; the card is acceptable for v1.

### Room board feed (server)
- A new subscription `rooms.watchBoards(room)` (or an extension of the room snapshot) that yields, for every live session in the room, a light projection:
  - session id, mode, seats (names, avatars)
  - per board: `fen`, `lastMove`, `turn`, clocks (`remainingMs`, `running`) sampled at `serverNow`, status and result
- Rules:
  - Coalesce changes, at most about 4 updates per second per room.
  - Spectator-safe: never anything a spectator can't see on the full view (Bughouse partner hints stay hidden; Chaos fog games later must send the spectator view).
  - Cost is one projection per change per room, not per watcher. Reuse `mode.view(state, spectator)` or a new cheap `mode.mini?(state)`.
- Clients that already hold `sessions.watch` for their own game don't need it for that game.

## 2. Watch all
- **Entry points:**
  - In the lobby's Live games section, "Watch all" whenever there is at least one live game. This also makes watching easier to find; testers missed the per-game Watch.
  - A Watch tab in the tournament page.
- **The screen** (`/watch` in the current room):
  - A responsive grid of MiniBoards with player names and clocks, sorted with your friends' games first and newest last.
  - Tap one to **focus** it: it becomes big (the normal spectator SessionScreen) and the others become a rail of minis (side on wide screens, a horizontal strip with wrap, no hidden scrolling, on phones).
  - Back returns to the grid.
- **Empty state:** "No games right now", with a button to the lobby.
- **Must fit:** 360x640, 390x780, 1030x583, 1260x555, 1280x720. PiP shows the first game only.

## 3. Minis beside your own game
- **On wide layouts** (SessionScreen `WIDE_QUERY`) with enough room, the other live games in the room appear as a column of up to 4 MiniBoards. They sit under the seat cards in the left column, or in a new column when the width allows.
  - Your board must not get smaller at 1280x720 or 1260x555. If there isn't room, show a compact "3 other games" chip that opens Watch all.
  - Tap a mini to open Watch all focused on it. Your game keeps running; leaving shows your game's "Back in" as today.
- Settings toggle "Show other games while I play", default on.
- Hidden on phones and in PiP.

## 4. Simul (new mode `simul`)
- One host plays 2 to 6 friends at once. It is one session with one standard board per opponent.
  - The host plays White on every board by default. The setup also offers alternating colors.
- **Setup** (table based): host opens a Simul table, friends sit, host starts.
- **Time:**
  - No clock (default).
  - Per-board clocks: each board has the host clock and the opponent clock, and the host's clock on a board runs only while it's the host's turn there. The host gets 2x the base time. Presets: 5+3, 10+5.
- **Rules:** standard chess per board, using the existing standard board helpers.
  - Each board ends on its own (mate, resign, flag, draw offer). Keep playing and Give time don't apply to Simul in v1; a flag ends that board.
  - The session ends when every board has ended. Score line: "Host 3½ – 1½".
  - Each board is recorded as its own game in history (`records` per board, `sessionBoard` index).
- **Host screen:**
  - The current board is big, with the other boards as a mini rail. A "your turn" glow shows on minis waiting for the host.
  - "Next board" button. Setting "Jump to the next board after I move" is on by default.
  - The keyboard shortcut N moves to the next waiting board.
- **Opponent screen:** your board big (the standard game UI), plus a small rail of the other simul boards (wide screens only).
- **Spectators:** Watch all inside the session, the same grid and focus behavior.
- **Limits:**
  - One session, so the 3 active games limit is unaffected.
  - Max 6 opponents.
  - A simul cannot start with fewer than 2 opponents.
- **Copy and help:** mode tile "Simul" with chip "1 v many", a howTo, and a Term.
- **Tests:** server mode tests for turn handling per board, clocks only on the host's turn per board, boards finishing independently, final score, records per board, resume after restart.
