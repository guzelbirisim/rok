# Rok: Chaos (experimental modes)

Status: idea pool triaged with the user on 2026-12-04. Inspired by Clash Royale's chaos mode: strange but creative rules, clearly labeled as an experiment, playable by different numbers of people.

**In v1:**
- Pieces from other games
- Rule roulette
- Fog of war
- Free-for-all for 3 or 4 players
- Draft

**Out of v1:** power cards, timed chaos events, bench casts, Chaos Royale, chaos teams.

## Where it lives
- **A new top-level tab "Chaos"** in the nav, with an "Experimental" chip. It opens the Chaos lobby (`/chaos`), which shows:
  - **Duel (2 players):** pick or roll the mutators (below), then challenge someone or open it for anyone, like Classic.
  - **Free-for-all (3 or 4 players):** a table that friends sit at. The host starts when 3 or 4 are seated.
  - **Winner stays (any number, 2+):** a queue for Duel. The winner stays, the loser goes to the back of the queue, and the next in line plays. This lets 3, 5 or 8 people take part in one room. Everyone in the queue watches the live duel.
  - **Roll the dice:** fills the mutators at random.
- Each game shows its mutators as chips ("Atomic", "Fog", "Draft", "Guests") with InfoHints, and a howTo per mutator.

## Mutators (combine freely, with listed exceptions)
1. **Rule roulette.** One variant per game, picked or rolled:
   - Standard
   - King of the Hill: your king reaching d4/e4/d5/e5 wins.
   - Three-check: the third check wins.
   - Atomic: a capture explodes; every piece next to the capture square except pawns is removed, the capturing piece included; kings can't capture; blowing up the enemy king wins.
   - Antichess: captures are forced, there is no check, the king is a normal piece, and losing all your pieces or being stalemated wins.
   - Crazyhouse: captured pieces change sides into your pocket and can be dropped; reuse the Bughouse pocket UI.
   - Horde: White is 36 pawns and wins by checkmate, Black wins by capturing every pawn.
   - Chess960: shuffled back rank, 960 castling rules.
2. **Pieces from other games ("Guests").** At the start, a few pieces per side are swapped for guests (the same swap for both sides, mirrored):
   - **Amazon** (queen + knight)
   - **Draughts man**: moves one square diagonally forward. It captures by jumping over an adjacent enemy diagonally (forward or back) onto the empty square behind, and chain jumps are allowed in one turn. On the last rank it becomes a **Draughts king** (moves and jumps any diagonal direction, one square).
   - **Cannon** (Chinese chess): moves like a rook and captures by jumping over exactly one piece of any color.
   - **Mole**: moves like a rook but wraps around the left and right edges (it digs under the board).
   - Guests can give check and be pinned like any piece. Values for Draft: Amazon 12, Cannon 5, Mole 5, Draughts man 2, Draughts king 4.
3. **Fog of war.** You see only your own pieces and the squares they can move to or attack (plus pawn push squares). There is no check: a king can move into danger, and capturing the king wins. The server sends each player only what they can see; spectators see everything, but players never get spectator data while playing.
4. **Draft.** Before move 1, each side has 60 s and 39 points to buy an army from a pool:
   - Standard pieces: Q 9, R 5, B 3, N 3, P 1.
   - Guests, if the Guests mutator is on.
   Each side places the army on its own first two ranks (an auto-placement button, then drag to rearrange) and must have exactly one king, which is free. When time runs out, the army is auto-completed and auto-placed. Neither side sees the other's draft until both are done (or time runs out).
5. **Free-for-all board** (FFA only): the 4 Player Chess cross board (14x14 without the corners).
   - Turn order: clockwise.
   - Capturing a king knocks that player out and turns their pieces to grey stones that block but never move. There is no check in FFA. The last king standing wins.
   - With 3 players the fourth army slot is empty.
   - Per-move timer of 30 s. If it runs out, a random legal move is played.
   - Guests, Fog and Draft work on this board too. Rule roulette is limited to Standard and Atomic here.

**Exceptions:**
- Fog turns off check for that game.
- Antichess, Horde and Crazyhouse don't combine with Draft.
- Chess960 replaces Draft's placement.

## Engine (decided)
- **Our own engine** for every Chaos game: `packages/rules/src/chaos/`. It is plain TypeScript, so the web can use it for move hints. chessops is GPL and server-only, so it is not allowed in the web bundle.
  - **Board geometry:** width, height and a playable-squares mask (8x8 and the 4P cross).
  - **Armies:** 2 to 4, each with a forward direction.
  - **Pieces:** a definition table covering leapers, riders, hoppers (Cannon), edge wrapping (Mole), draughts jumps with chains, and promotion.
  - **Variant hooks:** win conditions, explosions, forced captures, drops and pockets, check on/off.
  - **Fog visibility.**
  - **FEN-like serialization** for persistence, plus a compact view for clients.
- **Correctness:**
  - Perft tests against chessops as an oracle in server-side tests only (chessops is already a server dependency). Positions: standard, Chess960, Atomic, Antichess, King of the Hill, Three-check, Crazyhouse and Horde.
  - Hand-written tests for every guest piece and for fog visibility.
- **Board UI:** Board8 is built on chess.js and can't show guests or variants. Chaos needs its own board component, `ChaosBoard`, that renders from the engine's view and takes legal moves from the engine. It uses the same Arcade look as Board8 (bezel, last move, legal dots, drag and tap), has guest piece art in the same style as the set, renders the fog overlay, and handles a pocket bar for Crazyhouse. On the FFA cross board it can reuse FourPlayerBoard's layout ideas.
- **Server mode:**
  - Duel and FFA are new session modes (`chaos`, `chaosffa`) using the engine. The server is authoritative; clients get the per-viewer view (fog filtered).
  - Clocks: Duel uses normal clocks (default 10+0) and supports keep-playing and give-time. FFA uses the 30 s per-move deadline (the Vote mode deadline pattern).
  - History: Duel games are recorded with their mutators in the record. Replay of chaos games can come later; the history row says "Chaos · Atomic + Fog".
- Winner stays is a room-level queue in the Chaos lobby: a small service plus one section in the room snapshot.
