# Chaos engine

Pure TypeScript rules for Rok's Chaos games (spec: `docs/superpowers/specs/2026-12-04-rok-chaos-design.md`). No I/O and no chessops, so the web can use it for move hints. Import it as `chaos` from `@rok/rules`.

## Model

- **Boards.** `8x8` for duels and `cross` (14x14 without the 3x3 corners) for free-for-all. A square is `rank * width + file` from the bottom-left (a1 is 0 on both). `squareName`, `parseSquare`, `BOARD_8`, `BOARD_CROSS`.
- **Armies.** `white`/`black` in a duel; `red`, `blue`, `yellow`, `green` clockwise on the cross (a 3-player game leaves a seat out). Each army has a frame: `lane` 0..7 to its right along its back rank and `depth` forward from it (`squareAt`, `laneOf`, `depthOf`). White and Black mirror each other; the cross armies are rotations.
- **Pieces.** `p n b r q k` plus guests `a` Amazon, `c` Cannon, `w` Mole, `m` Draughts man, `d` Draughts king. `PIECES` holds each kind's letter, name, Draft value and movement (leap, ride, wrap ride, hop, pawn, draughts). Kinds and letters are stored in games and FENs, so they never change with a piece's name. Stones of a knocked-out army have `army: 'grey'`.
- **Config.** `ChaosMutators` is what players pick: `variant` (standard, koth, threeCheck, atomic, antichess, crazyhouse, horde, chess960), `guests`, `fog`, `draft`. `createConfig(mutators, { format, seed, armies? })` adds the rolled details (Chess960 number, guest swaps) and validates. `rollMutators(random, format)` is "Roll the dice"; `seededRandom(seed)` makes the random source.
- **Game.** `ChaosGame` is plain JSON and never mutated: config, position (board, armies with pockets, castling, checks and knock-outs, turn, en passant, counters), history (`{ army, id, san, from, to }`), repetition keys and outcome.

## Rules worth knowing

- Check applies only to duels without Fog, and not in Antichess. Without check a king may step into danger and capturing it wins (duel) or knocks that army out (free-for-all).
- Free-for-all: losing your king, resigning or having no legal move knocks you out; your pieces stay as grey stones that block, can be taken and never move. The last army standing wins. Pawns promote on the middle rank (depth 7) to a queen.
- Castling always follows Chess960 rules (king to lane 6 or 2, rook beside it); rights go to the outermost rook on each side of a back-rank king, so drafted and 960 armies castle too.
- Draughts jumps: every prefix of a chain is its own move; jumped pieces leave at once; a man promotes when a move ends on depth 7 or beyond; in Atomic the first capture explodes the jumper, so no chains.
- The Mole wraps along its own army's sideways axis. Cannons capture over exactly one screen of any color.
- Crazyhouse pockets promoted pieces as what they were (pawn, or man for a promoted Draughts king); pawns and men can't be dropped on depth 0 or 7.
- Draws: stalemate, threefold repetition, 50 moves per army without a capture or pawn move, bare kings (games with check).

## API

| Function | Use |
| --- | --- |
| `newGame(config, placements?)` | Start a game; Draft games pass every army's `Placed[]`. |
| `legalMoves(game)`, `findMove(game, id)`, `moveId(config, move)` | Moves for the side to move. Ids: `e2e4`, `e7e8q`, `N@f3`, castling as king square + rook square (`e1h1`), draughts chains as all landing squares (`c3e5g7`). |
| `play(game, move)` | Plays a move from `legalMoves`/`findMove`; adds SAN, knock-outs, outcome. Throws once the game is over. |
| `resign(game, army, reason)`, `drawGame(game)` | Duel: the other side wins. FFA: the army is knocked out. |
| `randomMove(game, random)` | For the FFA per-move timer. |
| `inCheck(game)` | The side to move is in check. |
| `viewFor(game, viewer)` | Per-viewer `ChaosView`: board text with fog as `?`, armies (other pockets hidden in fog), last move (dark squares null), checked kings, the viewer's legal moves with ids. `viewer` null is a spectator. Fog lifts when the game ends. |
| `historyFor(game, viewer)` | Move list with other armies' moves as `?` under fog. |
| `decodeBoard(geometry, text)` | Board text to cells for rendering. |
| `serialize(game)`, `deserialize(text)` | Compact JSON for the database. |
| `fromFen(fen, { variant, fog })`, `toFen(game)` | 8x8 FEN with guest letters, `~` promoted, `[pockets]`, X-FEN castling and `3+3` remaining checks. |
| `DRAFT_BUDGET`, `draftPool`, `validatePurchase`, `autoComplete`, `autoPlace`, `shufflePlacement`, `validatePlacement` | Draft: 39 points, max 15 pieces plus the free king, two back ranks. Use `shufflePlacement` for Chess960 drafts. |
| `visibleSquares(rulesOf(config), position, army)` | Fog sight per square. |
| `perft(game, depth)` | Move generator check. |

## Example

```ts
import { chaos } from '@rok/rules';

const config = chaos.createConfig({ variant: 'atomic', guests: true, fog: true, draft: false }, { format: 'duel', seed: 42 });
let game = chaos.newGame(config);
const move = chaos.findMove(game, 'e2e4');
if (move) game = chaos.play(game, move);
const view = chaos.viewFor(game, 'black'); // fogged board, black's legal moves
const saved = chaos.serialize(game);
```

Draft:

```ts
const purchase = chaos.autoComplete({ a: 1, m: 2 }); // when the 60 s run out
const placement = chaos.autoPlace(purchase); // or the player's own, checked with validatePlacement
const game = chaos.newGame(config, { white: placement, black: otherPlacement });
```

Tests: `packages/rules/src/chaos/*.test.ts` (guests, fog, free-for-all, draft, config, outcomes, random playouts) and `apps/server/src/chaos/perft.test.ts` (perft against chessops for every variant).
