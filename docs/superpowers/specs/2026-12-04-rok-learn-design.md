# Rok Learn and Advanced training

- Date: 2026-12-04
- Status: draft, awaiting review
- Design canvas: https://claude.ai/artifact/Jousvn5iTqjpbUQAt8Zn4f, page "Later: learning" (16 screens; exports in `.tmp/rok-design/learning/`)
- Builds on: `2026-12-03-rok-arcade-redesign-design.md` (Arcade parts 1 and 2 must be merged first, see Build plan)

## Summary

Rok gets a **Learn** area with two halves. The **Chess School** is a path of 6 units for beginners, each made of short interactive lessons that earn stars. **Advanced training** is a skill tree for players past the school: calculation, strategy, endgame theory and openings, each skill with 5 levels. Around both sit practice tools: rated **puzzles**, a **training mode** where a coach runs a danger check before every move, **weak spots and a weekly plan** computed from the player's own games, an **opening trainer** with a spaced-repetition **repertoire**, and **endgame drills** against perfect defense.

The canvas note says these need content as well as code. This spec fixes both: what every screen does, where every piece of content comes from and under which license, the server and web architecture, and a build split into six slices with strict file ownership.

## Goals

- A beginner who opens Learn knows what to do next ("Continue: Forks") and gets a reward after five minutes.
- Practice is built from the player's own games where possible: puzzles from their misses, a plan from their weak spots, repertoire checks against what they actually played.
- All content is legally redistributable: CC0, public domain, facts, or written by us.
- Keep every existing rule: 360px phones, Discord focused view (about 1030x583) and PiP (about 400x225), same-origin requests only, first load about 500 kB of JS, nothing GPL in the web bundle.

## Non-goals (this phase)

- The five locked skills on the canvas: Calculate 3 moves deep, Making a plan, Bishop vs knight, Typical middlegames, Gambits. They render locked with the caption "Coming later" whatever the player's levels.
- Puzzle leaderboards, puzzle races, multiplayer lessons, lessons for 4 Player Chess or Bughouse.
- Language-model explanations. Explanations are written by us or produced by the rule-based helper from Arcade part 2.
- Local 4 to 7 piece tablebases. Reminders by DM or channel posts.
- User-created lessons and courses; translations.

## Decisions

These settle the open questions on the canvas. Each is binding for the slices below.

1. **"8 of 18" counts stars, not lessons.** The chip has a star icon, and the phone screen's unit stars (3 + 3 + 2) add up to 8. The school has **6 units**, each worth up to 3 stars, so 18 in total. A unit's stars are the average of its lessons' stars, rounded down, shown once every lesson in it is done.
2. **Each unit has 6 lessons** ("Forks 3 of 6" counts finished lessons). Unit 1 has 6 taught lessons; units 2 to 6 have 5 taught lessons plus a **Checkpoint** built from the puzzle library. That is 31 hand-written lessons and 5 generated checkpoints.
3. **Unlocks.** Units and the lessons inside them unlock in order. Finished lessons can be replayed to improve stars. Lesson stars: 3 minus one per wrong move, wrong answer or hint, never below 1 once finished. In a `collect` step, each jump beyond par counts as one mistake (at most two).
4. **Continue** opens the first unfinished lesson of the first unfinished unit and is labelled with the unit ("Continue: Forks"). The **Up next** card shows that lesson's title, summary, step count and minutes. After the school, Continue opens the lowest-level unlocked skill.
5. **Advanced training unlocks** when all 6 units are finished, or at once after a **placement check**: one checkpoint puzzle per unit 2 to 6 plus one mate in 2, at least 5 of 6 solved. Practice tools are open from the start, except the endgame drills (after unit 3) and weak spots (after 5 analyzed games).
6. **Skill levels.** Every skill has 5 levels, drawn as the 5 bars. A level is a set of 10 exercises; scoring 70% or more fills the bar and opens the next level. Exercises inside a level are weighted 2x toward themes where the player's weak-spot score is below 50 ("picked by how you did in your recent games"). Skills 1 to 3 of a column open with Advanced training; skill 4 needs the three above at level 3 or more, and stays "Coming later" in this phase.
7. **Training level** = all filled skill bars divided by 2, rounded down (the canvas shows 24 bars and level 12). It is a summary number only; it unlocks nothing.
8. **Learn navigation.** A **Learn** item (lucide `GraduationCap`) sits between Play and You in the top bar and the phone tabs. Under the "LEARN" eyebrow, three tabs: **School**, **Advanced**, **Practice**. `/learn` opens School until the school is finished or skipped, then Advanced. Practice lists Puzzles, Endgame drill, Training game, Your weak spots and Openings.
9. **Grading happens in the browser and is reported to the server.** Learning progress has no prize and no leaderboard, so a cheater only fools themselves. The server validates ids and bounds (stars 0 to 3, scores within totals) and stores results. Game outcomes stay server-owned as before.
10. **Puzzle level** is Elo against the puzzle's rating: start 600, K = 40 for the first 30 puzzles then 20. Solved with a hint scores 0.5; a wrong move scores 0, shows the solution and ends the streak. Puzzles from your own games never change the level. The meter shows progress through the current 100-point band.
11. **Practice streak** counts UTC weeks (Monday to Sunday) in a row in which the player finished the weekly plan. It is separate from the quest streak and shown only on the plan.
12. **Board screens hide the phone tab bar** (`useGameScreen()`): lessons, puzzles, drills, exercises, the training game. Map, tree, plan and repertoire lists keep it. In PiP every Learn screen shows the compact summary line ("Learning: The knight fork").

## Screens and flow

All board screens share one layout (`LearnBoardLayout`): wide screens use the canvas's three columns (title and prompt, board, side panel); focused view narrows the side columns to 240px; phones stack a one-line title and prompt, the board, then the panel below; PiP shows the board and the prompt only.

| # | Screen | What it does |
|---|---|---|
| 01 | Chess school map | Winding path of 6 unit nodes: done (lime, stars), current (cyan glow, "3 of 6"), locked (lock icon). Header: "★ 8 of 18" chip and Continue. Up next card bottom right. Tapping a done or current unit opens its lesson list sheet. |
| 08 | Phone: learn | The same path vertically, alternating left and right, with a sticky Continue button above the tab bar. |
| 02 | Lesson | Eyebrow "Unit · lesson N", title, step bar (one segment per step), coach bubble with the step text, the board, and a step panel (stars collected and jumps for `collect`, options for `choose`, Start over). Finishing shows stars with `star-pop` and a Next button. |
| 03 | Puzzles | Prompt ("White to move. Win something."), theme chips (Forks, Pins, Mate in 1, Mate in 2, Hanging pieces, Endgames, Mix), puzzle streak, puzzle level with the last delta, Hint (highlights the piece to move), and the "From your games" card when the puzzle came from the player's game. The opponent's setup move plays first, animated. |
| 04 | Training mode | A game against a bot (in-browser Stockfish, like `/computer`) with the coach panel "Danger check": Checks, Captures, Threats, each with a tick or cross and one sentence, plus arrows and circles on the board. An Idea line offers a hint for the move on request. Hide the coach is remembered. Games are saved like computer games. |
| 05 | Weak spots and plan | Six bars from the last 20 analyzed games: Forks, Back-rank mates, Endgames, Pins, Openings, Using your clock, each 0 to 100 with one caption. This week's plan has three items with Start buttons and a total time; the practice streak sits below. Before 5 games: an empty state with a counter. |
| 06 | Opening trainer | A course (for example the Italian Game): move chips, the next move explained in the coach bubble, arrows for the course move and the popular alternatives, "Popular here" list with names, progress ("4 of 9 moves learned") and Quiz me on it. A course page also offers Add to my repertoire. |
| 16 | Repertoire | Lines per color with learned/due badges, Add a line from one of your games, "N positions to review today" with Review now, due cards with mini boards, and notices when a game left the repertoire. |
| 07 | Endgame drill | Four drills against perfect defense: queen mate, rook mate, win with king and pawn, hold the draw. The box (squares the lone king can still reach) is drawn on the board with its size; a hint shows the move that shrinks it most. Goal with star thresholds and the stalemate warning. |
| 09 | Skill tree | Four columns (Calculation, Strategy, Endgame theory, Openings), skills with level bars, training level chip, locked rows, caption about levels. |
| 10 | Visualization | Moves from the starting position as chips, board with coordinates but no pieces, two questions (tap a square, or choose). Level n plays 2n half-moves. |
| 11 | Count the captures | Locked board, attack and defend counters, the question "Is Nxe5 safe?", and the explanation after answering. |
| 12 | Guess the move | A master game from one side's view: guess each move, see what was played with a note, score per move, running total and history. |
| 13 | Pawn structures | A structure explained with marked squares (outposts, blockade square, the weak pawn) and two "wants" lists, then Play it from both sides: the model position against the bot as each color. |
| 14 | Threat finder | "What does White want?": tap every real threat among four options; wrong picks explain why they are not threats. Used for the skill "What do they want?". |
| 15 | Endgame theory | Rule card, exercise against perfect defense, "Result if both play perfectly", Play as White or Defend as Black. Used by Key squares, Opposition and Rook endings. |

Screens the canvas does not draw use the nearest drawn one: **Good and bad pieces** uses the lesson player (`choose` and `move` steps), **Opening traps** uses the lesson player for named traps and the puzzle screen for library puzzles themed `opening`, **Checkpoints** use the puzzle screen without rating changes.

### Coach checks (training mode)

Computed in the browser before each of the player's moves. Checks: any checking move for either side (chess.js). Captures: the player's pieces the opponent can win, using static exchange evaluation (`see` in `packages/rules`). Threats: the in-browser engine searches the position with the opponent to move again (depth 10); if that gains 150 centipawns or more, or mates, it is a threat, described by part 2's explanation helper (pin, fork, hanging piece, back rank, mate), else "Bg4 attacks your queen" style text from the move itself. When the player is in check, Threats says so and skips the search.

### Weak spots and plan

A server job analyzes each player's last 20 standard games (live, computer, daily, import) with the engine pool at depth 12 and stores one review per game and player. The classifier is part 2's (in `packages/rules`), the motif detection part 2's explanation helper.

- **Forks, Pins, Back-rank mates:** a *chance* is a position where the engine's best move shows the motif and is worth 10 win% more than the played move, or was played. *Found* = played it or a move within 2 win%; *missed* = the rest; *allowed* = the player's mistakes and blunders whose punishing reply shows the motif. Score = 100 x (found + 1) / (found + missed + allowed + 2). Caption: "You missed N forks in your last 20 games" or "Missed N, allowed M".
- **Endgames:** average move accuracy in positions where each side has at most 13 points of non-pawn material. The caption names the most frequent material type among the errors ("Rook endings drift to draws" when rook endings lost the most win%).
- **Openings:** average accuracy of the first 10 own moves; caption names the most played opening with accuracy above 80 ("You know the Italian well").
- **Using your clock:** games with a clock only. 100 minus 15 per loss on time minus 5 per mistake or blunder played in under 3 seconds with more than a minute left, clamped to 0 to 100.

The **plan** is made each Monday (UTC) or on first visit: (1) 10 puzzles for the weakest tactical spot, own-game puzzles first; (2) the lesson or skill level that matches the second-weakest area (map in `coach/plan.ts`: forks to the Forks unit or puzzles, back rank to "Back-rank mate", pins to unit 5, endgames to Rook endings or the drills, openings to the course of the player's main opening, clock to a training game); (3) a training game, coach on, against one level above the highest bot level the player beat in those games (at least level 2). Each item records progress through `learn.record`; finishing all three extends the practice streak.

**Own-game puzzles:** when the review finds a missed chance worth 20 win% or more, the engine line from that position (MultiPV 2, at most 3 player moves, each with a 15 win% gap to the second line) becomes a puzzle linked to the game, with the opponent's name and date for the "From your games" card.

### Repertoire

Cards are positions where the player is to move in one of their lines, keyed by EPD, with the accepted moves. Leitner boxes with intervals 1, 3, 7, 16 and 35 days: right moves a card up a box, wrong sends it to box 1, due tomorrow (canvas copy). A line is added from a course or from a stored game (moves up to the first non-book or 12th own move). Every own move in a new line is checked by the engine pool at depth 16; a move that loses 8 win% or more is flagged "Stockfish prefers Nf3 here" and the player chooses. After each analyzed game the coach job compares its opening with the player's repertoire: if the player left their own line, that card is due today and a notice appears; if the opponent played a move the repertoire doesn't cover, the notice offers to add the engine's best reply. Skill level for "Your repertoire": 5, 15, 30, 50 and 80 cards in box 2 or higher.

### Endgames

Drills: 3 stars at or under the drill's `par` moves, 2 at par + 6, 1 for any win within the 50-move rule; stalemate or a draw is a miss and offers a retry. The canvas example (queen mate, 3 stars at 10 moves) has par 10. The box is the connected area of squares the lone king can reach that the queen or rook doesn't attack (pure helper `kingBox`). Theory skills: Key squares and Opposition use king and pawn positions (5 levels of 5 exercises each, from the rule card to races); Rook endings uses Lucena and Philidor positions. Pass an exercise by reaching the theoretical result.

## Content plan

All content lives on the server and is fetched per lesson or exercise. Nothing below enters the web bundle.

| Content | Source | License | Build | Output and size budget |
|---|---|---|---|---|
| 31 lessons, 6 units | written by us | ours | typed TS files | `modules/school/content/`, about 150 kB |
| Puzzle library | Lichess puzzle DB | CC0 | `scripts/learn/build-puzzles.ts` | `puzzles.json.gz`, at most 2 MB, 24,000 puzzles |
| Master games | historical games (facts) and Lichess standard games | public domain facts; CC0 | `build-games.ts` | `games.json.gz`, at most 600 kB |
| Count the captures, Threat finder | positions from the two sources above | CC0 / facts | `build-exercises.ts` | `counting.json`, `threats.json`, 150 kB |
| Opening courses and trainer | lichess-org/chess-openings, our explanations | CC0 | `build-openings.ts` | `courses.json`, `lines.json`, 300 kB |
| Endgame drills (3 pieces) | generated by our code | ours | at first use on the server | in memory, about 1.4 MB |
| Rook endings (5 pieces) | Lichess tablebase API, proxied | API use, results cached | none | SQLite cache |
| Pawn structures, Good and bad pieces, Opening traps | written by us, positions from historical games | ours, facts | typed TS files | about 60 kB |

Generated outputs go in `apps/server/src/modules/<module>/content/data/` and are committed, with a `NOTICE.txt` naming source, license and URL, like `scripts/data/puzzles.seed.NOTICE.txt`. Build scripts need network and CPU and are run by content authors, not CI. CI runs tests that validate every committed file (schema, legal moves, solutions).

### Licenses checked

- Lichess open database: "Database exports are released under the Creative Commons CC0 license" (https://database.lichess.org/). This covers the puzzle file and the standard rated games.
- Lichess **broadcast** games are **CC BY-SA 4.0** (same page). ShareAlike is outside our allowed list, so broadcast games are **not used**.
- lichess-org/chess-openings: "As a collection of facts, this data set is in the public domain ... released under the CC0 Public Domain Dedication" (https://github.com/lichess-org/chess-openings, `COPYING.txt`).
- Tablebase: the API is documented at https://lichess.org/api (tag Tablebase); its hostname is `tablebase.lichess.org`. The API asks for one request at a time and a `User-Agent` naming the app; a 429 means wait a minute. The server code (`lila-tablebase`) is AGPL, but we only call the public API and store results, nothing of the code.
- Historical game scores are facts. We take moves only from public-domain sources (books published more than 95 years ago, so in the US public domain, or games played before 1950 by long-dead players), check them against a second source, and write every note ourselves. We never copy annotations or the selection of a modern database.
- Stockfish stays GPL on the server and in the separate browser worker, as today.

### Lessons

| Unit | Lessons (what each teaches) |
|---|---|
| 1 How pieces move | The rook moves in straight lines · The bishop slides on diagonals · The knight jumps in an L · The queen does both · The king takes one step · Pawns march and promote (all `collect` steps and first captures) |
| 2 Captures and check | Taking pieces (capture squares) · Piece values (1, 3, 3, 5, 9 and fair trades) · Check and the three ways out (move, block, capture) · Don't hang your pieces (attacked vs defended) · Castling and en passant · Checkpoint (theme `hangingPiece`) |
| 3 Checkmate patterns | Checkmate or stalemate? · Back-rank mate · The queen and king mate together · The rook ladder · Smothered mate · Checkpoint (`mateIn1`, `backRankMate`) |
| 4 Forks | Double attack · Pawn forks · Queen forks · The knight fork · The royal fork (king and queen) · Checkpoint (`fork`) |
| 5 Pins and skewers | What a pin is (to the king, to the queen) · Pile up on a pinned piece · Get out of a pin · Skewers · Discovered attacks · Checkpoint (`pin`, `skewer`, `discoveredAttack`) |
| 6 Opening basics | Control the center · Develop knights and bishops · Castle early · Don't bring the queen out early · Your first opening: the Italian (links the trainer) · Checkpoint (`opening`, rating under 900) |

A checkpoint is 6 library puzzles from the listed themes rated 400 to 900: 6 solved = 3 stars, 5 = 2, 4 = 1, fewer = retry.

**Lesson format** (`packages/shared/src/learn/lesson.ts`). Text supports two marks only: `[[Nc7]]` (lime move or square) and `*words*` (yellow emphasis).

```ts
export type Sq = string; // 'e4'
export interface Marks { arrows?: { from: Sq; to: Sq; tint?: 'lime' | 'cyan' | 'pink' | 'orange' }[]; circles?: Sq[]; good?: Sq[]; bad?: Sq[] }
export type LessonStep =
  | { kind: 'explain'; text: string; fen: string; marks?: Marks }
  /** `line` alternates player and scripted replies in UCI. 'any-mate' accepts any mating first move. */
  | { kind: 'move'; text: string; fen: string; line: string[]; accept?: 'line' | 'any-mate'; hint: string; wrong?: Record<string, string>; done: string; marks?: Marks }
  | { kind: 'choose'; text: string; fen?: string; options: { text: string; correct?: true; why: string }[]; marks?: Marks }
  /** One piece on an empty board (chess.js needs kings, so moves come from `pieceMoves` in packages/rules). */
  | { kind: 'collect'; text: string; piece: 'R' | 'B' | 'N' | 'Q' | 'K' | 'P'; from: Sq; targets: Sq[]; blocked?: Sq[]; par: number };
export interface Lesson { id: string; unit: UnitId; title: string; summary: string; minutes: number; steps: LessonStep[] }
```

Example, `modules/school/content/forks/knight-fork.ts` (positions and lines checked with chess.js):

```ts
export const knightFork: Lesson = {
  id: 'forks/knight-fork', unit: 'forks', title: 'The knight fork', minutes: 5,
  summary: 'One knight, two targets.',
  steps: [
    { kind: 'explain', fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1',
      text: 'A *fork* is one piece attacking two things at once. Knights are great at it: they jump, so nothing can block them. This knight checks the king and hits the rook.',
      marks: { arrows: [{ from: 'c7', to: 'e8', tint: 'pink' }, { from: 'c7', to: 'a8', tint: 'pink' }] } },
    { kind: 'move', fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', line: ['d5c7', 'e8d7', 'c7a8'],
      text: 'Your turn. Find the square where the knight checks the king *and* attacks the rook.',
      hint: 'Look at the squares next to the rook.',
      wrong: { d5f6: 'Check, but nothing else is attacked. The king just steps away.' },
      done: 'The king has to move, and [[Nxa8]] wins the rook.' },
    { kind: 'choose', fen: 'r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1', text: 'Why does the fork work?',
      options: [
        { text: 'Black must answer the check first', correct: true, why: 'Right. A check has to be answered, so there is no time to save the rook.' },
        { text: 'The knight can capture the king', why: 'Kings are never captured. Check means the king must get out of attack.' },
        { text: 'The rook cannot move', why: 'It could move, but Black has to deal with the check first.' },
      ] },
    { kind: 'move', fen: '2q3k1/5ppp/8/3N4/8/8/5PPP/6K1 w - - 0 1', line: ['d5e7', 'g8h8', 'e7c8'],
      text: 'Fork the king and the queen. Pick a square nobody guards.',
      hint: 'The queen is on c8. Which knight square hits c8 and g8?',
      wrong: { d5f6: 'The g7 pawn takes your knight.' },
      done: 'A *royal fork*: [[Ne7+]] then [[Nxc8]] wins the queen.' },
  ],
};
```

The canvas's knight lesson is `{ kind: 'collect', piece: 'N', from: 'b1', targets: ['c3', 'd5', 'f6'], par: 3 }`.

### Puzzle library

- Download: https://database.lichess.org/lichess_db_puzzle.csv.zst, 311,006,374 bytes (version of 2026-12-01), 6,217,718 puzzles. Columns: `PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags,DailyDate`. The first move in `Moves` is the opponent's; the solution starts with the second.
- Decompression in Node 24: `zlib.zstdDecompress*` exists since v23.8.0 but is marked experimental (stability 1). The file is written by pzstd: every compressed frame is preceded by an 8+4 byte *skippable frame* holding the next frame's size, and Node's decoder rejects that header ("Unknown frame descriptor"; tested on Node 24.19.0). The script therefore streams the `fetch` body, reads each skippable header (magic `0x184D2A50`, length 4, frame size as uint32 LE), and passes exactly that frame to `zlib.zstdDecompressSync`; each frame is 32 MiB of CSV, about 176,000 lines, so the whole file is about 35 frames, 1.1 GB, never held at once. `--file <path>` reads a local copy instead.
- Selection: rating deviation 90 or less, popularity 85 or more, at least 1,000 plays. Buckets: 12 themes (`fork`, `pin`, `skewer`, `discoveredAttack`, `hangingPiece`, `mateIn1`, `mateIn2`, `backRankMate`, `smotheredMate`, `endgame`, `opening`, `trappedPiece`) x 20 rating bands of 100 from 400 to 2400, top 100 per bucket by popularity then plays then id (deterministic). Duplicates across buckets are stored once with all their themes. Each solution is replayed with chess.js; failures are dropped and counted.
- Output: `modules/puzzles/content/data/puzzles.json.gz` (at most 24,000 rows, under 2 MB gzipped) plus `NOTICE.txt`. The existing `scripts/data/puzzles.seed.json` stays as the daily seed input.
- Serving: the puzzles service loads the file lazily on the first puzzle request into an in-memory index (theme to rating-sorted arrays, about 8 MB of heap). `next` picks an unseen puzzle within 75 of the player's level, widening by 75 up to 400, and returns one puzzle at a time. "Mix" draws from all themes; "Hanging pieces" is `hangingPiece`, "Endgames" is `endgame`.

### Master games (Guess the move, Visualization, positions)

- **Classics (about 30 games):** famous games from 1850 to 1940, for example the Opera Game (Morphy vs Duke of Brunswick and Count Isouard, Paris 1858, the canvas example), the Immortal and Evergreen games (Anderssen, 1851 and 1852), Réti vs Tartakower (Vienna 1910), Edward Lasker vs Thomas (London 1912) and Capablanca's short wins. Stored as PGN in `modules/exercises/content/classics.pgn` with our own notes on the key moves.
- **Lichess games (about 40):** streamed from the latest monthly standard file (https://database.lichess.org/standard/, CC0; a partial download decompresses fine, so the script stops after enough matches). Kept: both players rated 2300 or more, rapid or classical, no `BOT` titles, 30 to 70 moves, decisive, at most one blunder by the winner per the file's `%eval` tags. Player names are dropped: the header reads "Lichess rapid game, 2026 · 2512 vs 2488".
- For every guessable ply (the chosen side's moves from move 5) the script stores the engine's top 5 moves (depth 18) with win%. Scoring without a live engine: exact = +5 ("Exactly what Morphy played" when the move has a note, else "Matched"); within 3 win% of the played move = +3 ("Just as good"); within 10 = +2 ("Close", with what was played); otherwise 0. Levels: 1 short classics, 2 longer classics, 3 to 5 Lichess games by length and how often the engine disagreed with the played move.

### Count the captures and Threat finder

`build-exercises.ts` takes positions from the puzzle library and the master games. **Counting:** a capture on a square with at least two attackers and one defender; the answer comes from `see` and is kept only when the engine agrees (eval after the exchange within 50 cp of what `see` predicts). Levels: 1 equal pieces, 2 different values, 3 batteries and x-rays, 4 pinned defenders (where counting alone is wrong, explained), 5 mixed. **Threats:** the position after the opponent's move; with the opponent to move again, MultiPV 6 at depth 16; moves that win 200 cp or more, or mate, are threats; one good move that wins nothing next move is the distractor ("a fine idea, but it isn't a threat yet"). Options get generated captions (captures, checks, mates). About 500 counting and 300 threat positions.

### Endgames

- **3-piece tables, generated by us:** a retrograde generator in `packages/rules/src/endgame/` builds distance-to-mate tables for KQ vs K and KR vs K, and win/draw plus distance to a safe promotion for KP vs K (one byte per position and side to move, about 1.4 MB together). The server builds them once on first use (well under a few seconds) and plays the longest defense. Tests pin known facts: the longest KQ vs K mate is 10 moves, KR vs K 16, and standard key-square positions.
- **Rook endings (5 pieces):** the server proxies `https://tablebase.lichess.org/standard?fen=...` one request at a time with `User-Agent: Rok (<PUBLIC_URL>)`, caches results in SQLite by EPD, and backs off a minute on 429. This needs an **egress allowance for `tablebase.lichess.org:443`**. If it is unreachable, the engine pool answers at depth 20 and the panel says "Strong defense" instead of "Perfect defense".
- The browser never calls either; it asks `learn.endgames.reply`.

### Openings

`build-openings.ts` downloads `a.tsv` to `e.tsv` from `https://raw.githubusercontent.com/lichess-org/chess-openings/master/` (columns `eco`, `name`, `pgn`) and writes `lines.json` (every named line in UCI, used for names, "Popular here" labels and visualization sequences). Courses are written by us in `modules/openings/content/courses.ts`: 10 courses (Italian Game, Ruy Lopez, Scotch Game, London System, Queen's Gambit as White; Caro-Kann Advance, French Advance, Alapin vs the Sicilian, Italian and Queen's Gambit Declined as Black), each 6 to 12 own moves with one explanation per own move. "Popular here" counts come from the same Lichess game sample (both players 1800 or more); the script fails if a course move loses 8 win% or more at depth 18. A course move counts as learned after two correct quiz answers on different days.

### Hand-written exercises

Pawn structures (5 levels: isolated queen's pawn, hanging pawns, Carlsbad, French chain, doubled c-pawns), Good and bad pieces (5 levels x 6 positions) and Opening traps (10 classic traps such as Legal's mate, the Fishing Pole and the Lasker trap, plus library puzzles themed `opening`) use the lesson format. Model positions come from historical games or are composed by us. "Play it from both sides" plays 15 moves against the in-browser bot at level 6 and passes if the eval stays within 50 cp of the start.

## Architecture

### Server

Six modules, each `router.ts`, `service.ts`, `schema.ts`, tests, wired in `services.ts`, `trpc/router.ts` and `db/schema.ts`. All procedures are `authedProcedure` and live under one `learn` router composed in `modules/learn/router.ts`.

| Module | Tables | Procedures (`learn.*`) |
|---|---|---|
| `learn` (skeleton) | `learn_progress` (user, item id, stars, level, score, `data` json, updated; PK user+item), `learn_attempts` (append-only: user, item, exercise, outcome, stars, score, ms, at), `learn_profiles` (user PK, puzzle level, puzzles played, puzzle streak, best streak, practice streak, last plan week, placement passed) | `overview`, `record`, `placement` |
| `school` | none | `school.lesson({ id })` |
| `puzzles` | `puzzle_seen` (user, puzzle, outcome, at) | `puzzles.next({ theme })`, `puzzles.result({ id, outcome, ms })` |
| `coach` | `coach_reviews` (game, user, color, version, quality, motifs json, phases json, at), `coach_puzzles` (id, user, game, ply, fen, moves, theme, opponent, played at), `coach_plans` (user, week, items json, done json) | `coach.weakSpots`, `coach.plan`, `coach.planStep({ step })` |
| `openings` | `repertoire_lines` (id, user, color, name, moves, source, created), `repertoire_cards` (user, color, epd, moves json, box, due day, last answer; PK user+color+epd), `repertoire_notices` (user, game, ply, kind `left-line` or `uncovered`, suggested move, dismissed) | `openings.courses`, `openings.course({ id })`, `openings.quiz({ course, ply, correct })`, `repertoire.get`, `repertoire.addLine`, `repertoire.fromGame({ gameId })`, `repertoire.due`, `repertoire.answer({ epd, uci })`, `repertoire.dismiss({ noticeId })` |
| `endgames` | `tablebase_cache` (epd PK, json, fetched at) | `endgames.drill({ id })`, `endgames.exercise({ skill, level, index })`, `endgames.reply({ fen, mode })` |
| `exercises` | none (results via `learn.record`) | `exercises.next({ skill, level })`, `exercises.game({ id })` |

- `learn.overview` returns everything the map, tree and tabs need in one call: units with lesson states and stars, star totals, Continue and Up next targets, skill levels and locks, training level, puzzle level, practice streak, and which practice tools are open.
- Item ids come from a catalog in `packages/shared/src/learn/catalog.ts` (`school/<unit>/<lesson>`, `skill/<skill>/<level>`, `drill/<id>`, `opening/<course>`); `record` rejects unknown ids. Other modules write progress only through the exported `LearnService.record` (for example the openings service sets the repertoire skill level as cards move up), never through their own tables.
- **Analysis job** (`coach/analysis.ts`): listens to `session.finished` and, on `coach.weakSpots` or `coach.plan`, queues the caller's unanalyzed games among their last 20. One game at a time, owner `coach`, depth 12, so quest and bot moves keep priority in the pool's queue. After storing a review it emits `coach.reviewed` (`{ userId, gameId }`). If part 2 already provides a reusable game analyzer, the coach uses it rather than adding a second one.
- Content files are read lazily on first use and kept in memory; nothing is preloaded at startup.

### Shared and rules

- `packages/shared/src/learn/`: `catalog.ts`, `progress.ts` (overview and record schemas), `lesson.ts`, `puzzles.ts`, `coach.ts`, `openings.ts`, `endgames.ts`, `exercises.ts`. The skeleton creates the folder and the `index.ts` exports.
- `packages/rules/src/learn/`: `see.ts` (static exchange), `pieceMoves.ts`, `stars.ts` (lesson, drill and checkpoint stars), `levels.ts` (skill level and training level), `elo.ts`, `srs.ts` (Leitner), `kingBox.ts`, `danger.ts` (checks and captures), and `endgame/` (table generator). All pure, all tested.
- The classifier and the explanation helper are part 2's, in `packages/rules`, used unchanged.

### Web

- `apps/web/src/features/learn/`: `home/` (tabs, map, phone path, skill tree, practice list), `layout/` (`LearnBoardLayout`, `CoachBubble`, `StepBar`, `RichText` for the two text marks), `lesson/`, `puzzles/`, `coach/` (training mode, weak spots, plan), `openings/` (trainer, repertoire), `endgames/`, `exercises/` (visualization, counting, guess, structures, threats).
- Routes (thin files in `src/routes/`): `/learn`, `/learn/advanced`, `/learn/practice`, `/learn/school/$unit/$lesson`, `/learn/puzzles`, `/learn/training`, `/learn/plan`, `/learn/openings`, `/learn/openings/$course`, `/learn/repertoire`, `/learn/repertoire/review`, `/learn/drills/$drill`, `/learn/skills/$skill`. None are public.
- Shell: one line in `app/shell/nav.ts` and the PiP summary line in `CompactSummary.tsx`. `isNavActive` already covers `/learn/*`.
- Reuse: `Board8` for every board (new props below), the Arcade kit (`Panel`, `Chip`, `Stars`, `Meter`, `StreakChip`, `Button`, `EmptyState`, `InfoHint`, `Term`), `useEngine` for the training game, threats and "play it from both sides", the computer game's state helpers (`features/computer/game.ts`) for the training game, `loadOpenings` for names, `star-pop` and confetti for rewards. New chess words (fork, pin, skewer, outpost, opposition, key square, isolated pawn, repertoire) go in `glossary.ts`.
- **Board8 additions** (skeleton slice): `onSquareTap(square)` for tap answers, `marks` (circles, good and bad square tints, the box outline) drawn in the existing overlay, and `coordinatesOnSquares` for the visualization board. Hidden pieces need no prop: pass an empty position.

### Bundle impact

The shell gains one nav item and the `GraduationCap` icon (well under 1 kB). Every Learn screen is a route chunk (`autoCodeSplitting`), and all content arrives over tRPC, so the first load does not grow. The new pure helpers are imported only by Learn chunks. No new dependencies: zstd is built into Node, chess.js and Stockfish are already there. Budget: each Learn route chunk under 40 kB gzipped beyond the shared Board8 and chess.js chunks; the slice owner reports it in the PR.

## Build plan

Learn starts after Arcade part 1 and part 2 are merged (part 2 moves the classifier and adds the explanation helper). All six slices work in one branch, `feat/learn`. Slice 1 lands first; the others start from it and touch only their own files. Nobody generates migrations except slice 1, which runs `npm run db:generate -w @rok/server` once after every slice has merged.

Slice 1 also creates, empty, the files other slices then own: each module's `router.ts`, `service.ts` and `schema.ts` (already wired), each `packages/shared/src/learn/*.ts` file (already exported), and `features/learn/{openings,endgames,exercises}/skills.tsx`, each exporting an empty `skillScreens` record that the skill route reads. It adds all the glossary words listed above in one go. After that, ownership moves to the slice named below.

| Slice | Owns | Depends on |
|---|---|---|
| 1 Skeleton and home | `packages/shared/src/learn/{index,catalog,progress,lesson}.ts` (the lesson types exactly as above, since slices 2, 4 and 6 all write lessons); `packages/rules/src/learn/{see,pieceMoves,stars,levels}.ts`; `apps/server/src/modules/learn/`; edits to `services.ts`, `trpc/router.ts`, `db/schema.ts`, `packages/shared/src/index.ts`, `packages/rules/src/index.ts`; `apps/web/src/features/learn/{home,layout}/`; routes `learn.index`, `learn.advanced`, `learn.practice`, `learn.skills.$skill`; `nav.ts`, `CompactSummary.tsx`, `Board8.tsx`, `glossary.ts`; the migration | Arcade parts 1 and 2 |
| 2 Chess School | `modules/school/`; `features/learn/lesson/` (its `LessonPlayer` is reused by slices 4 and 6 for traps, structures and pieces); route `learn.school.$unit.$lesson`; all 31 lessons and the checkpoints | 1 (checkpoints read the puzzles service from slice 3 through its exported `pick(themes, band, n)`; until it lands, tests use a fake) |
| 3 Puzzles and coach | `shared/learn/{puzzles,coach}.ts`; `rules/learn/{elo,danger}.ts`; `modules/{puzzles,coach}/`; `scripts/learn/build-puzzles.ts`; `features/learn/{puzzles,coach}/`; routes `learn.puzzles`, `learn.training`, `learn.plan`; `engine/` changes if the pool needs a low-priority owner | 1 |
| 4 Openings | `shared/learn/openings.ts`; `rules/learn/srs.ts`; `modules/openings/`; `scripts/learn/build-openings.ts`; `features/learn/openings/` (including its `skills.tsx`); routes `learn.openings*`, `learn.repertoire*`; the Opening traps content | 1; 2's `LessonPlayer` for traps; the `coach.reviewed` event from slice 3 (`{ userId, gameId }`), which the openings service listens to for deviations |
| 5 Endgames | `shared/learn/endgames.ts`; `rules/learn/kingBox.ts`, `rules/src/endgame/`; `modules/endgames/`; `features/learn/endgames/` (including its `skills.tsx`); route `learn.drills.$drill`; the Key squares, Opposition and Rook endings exercise content; the `env.ts` field `TABLEBASE_URL` (default `https://tablebase.lichess.org`, empty disables) | 1 |
| 6 Exercises | `shared/learn/exercises.ts`; `modules/exercises/`; `scripts/learn/{build-games,build-exercises}.ts`; `features/learn/exercises/` (including its `skills.tsx`); classics PGN; Pawn structures and Good and bad pieces content | 1; 2's `LessonPlayer` for structures and pieces; 3's library file as input to its build script |

### Tests and acceptance per slice

1. **Tests:** catalog ids are unique and every lesson id has a unit; `record` rejects unknown ids and out-of-range stars; unit stars, Continue and Up next targets for a fresh player, the canvas state (8 of 18, "Continue: Forks", 3 of 6) and a finished school; skill unlocks and training level (24 bars give 12); `see` on equal and unequal exchanges and x-rays; `pieceMoves`; nav active state for `/learn/*`. **Acceptance:** the Learn item, tabs, map (desktop and phone), skill tree and practice list render from `learn.overview` at 360x640, 390x780, 1030x583 and 1280x720, PiP shows the summary line, first-load JS unchanged within 1 kB.
2. **Tests:** every lesson validates against the schema; every `fen` loads in chess.js (except `collect`); every `line` is legal and every `accept: 'any-mate'` position has a mate in one; `wrong` keys are legal moves; star calculation for mistakes and hints. **Acceptance:** all 31 lessons and 5 checkpoints play end to end, the knight lesson matches screen 02, stars and unit progress update the map.
3. **Tests:** the frame splitter on a small pzstd fixture, the bucket selection on a fixture CSV; `next` never repeats and respects the rating window; Elo updates; weak-spot scores on a fixture of reviewed games (including fewer than 5 games); plan composition and the practice streak across weeks; own-puzzle extraction with `FakeEngine`; `danger` checks and captures. **Acceptance:** screens 03, 04 and 05 work as drawn; the library file is under 2 MB; a played live game updates weak spots without a page reload.
4. **Tests:** TSV parsing; course validation (legal moves, explanation per own move); Leitner scheduling across days; adding a line from a game; deviation detection both ways. **Acceptance:** screens 06 and 16 work as drawn; a course can be learned and quizzed; adding a bad move shows the Stockfish warning.
5. **Tests:** generator facts (KQK 10, KRK 16, key-square cases, a rook pawn draw); `kingBox` sizes for the canvas position; drill stars; the proxy with a fake fetch (cache hit, 429 back-off, fallback label). **Acceptance:** screens 07 and 15 work as drawn; drills run with the network off; rook endings show "Perfect defense" with egress and "Strong defense" without.
6. **Tests:** classic PGNs replay legally; guess scoring at each threshold; visualization question generation for levels 1 to 5; counting answers agree with `see`; threat options contain at least one threat and one distractor. **Acceptance:** screens 10 to 14 work as drawn; the Opera Game plays as on screen 12.

Every slice: `npm run check` and `npm test` pass, and its screens are checked in a browser at the five sizes in AGENTS.md.

## Risks

- **Content volume.** 31 lessons, 10 courses, 30 classic games with notes and the hand-written exercises are most of the work. Mitigation: the lesson format is small, tests catch broken positions, and each slice owns its content.
- **Node zstd is experimental** and rejects pzstd's skippable frames. Mitigation: the build script splits frames itself; it is a dev-only script, so a Node change can't break the app.
- **Server CPU.** Analyzing 20 games per player is about 80 positions per game at depth 12. Mitigation: one game at a time, only for players who open the plan or weak spots, results kept per game.
- **Tablebase availability and policy.** The proxy depends on Lichess's goodwill and the egress allowance. Mitigation: cache, one request at a time, Stockfish fallback, and every other endgame works offline.
- **Client-graded progress** can be faked. Accepted (decision 9); nothing competitive depends on it.
- **Focused-view height.** Three columns plus a board are tight at 583px. Mitigation: `LearnBoardLayout` narrows the side columns and moves long text into the coach bubble with scrolling inside it, never the page.
- **Privacy.** Lichess player names are dropped; own-game puzzles show only the opponent's display name to the player who played the game.
