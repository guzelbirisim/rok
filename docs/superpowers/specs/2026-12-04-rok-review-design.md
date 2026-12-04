# Rok review rebuild (arcade part 3)

- Date: 2026-12-04
- Status: building
- Parent spec: `2026-12-03-rok-arcade-redesign-design.md` (its "Decisions parts 2 to 4 rely on" are binding here)
- Canvas: 20 Game report, 21 Step through, 22 Explore, 23 Retry your mistakes, 24 Retry results, 34 Phone review, plus 25 for the picture-in-picture shape

## Summary

The review at `/games/$id/review` becomes four views of one analyzed game: a **report** that says how the game went, a **step through** that explains every move, an **explore** board for trying other moves with the engine's two best lines, and **retry your mistakes**, a short practice round over the viewer's own mistakes with stars at the end. Everything still runs in the browser with the lite Stockfish worker, and the analysis stays cached per game in localStorage (`chessdc.review.<id>`, unchanged), so switching views or coming back never re-analyzes.

## Navigation

One route, the view lives in the search params so the back button and shared links work: `?view=report|step|explore|retry&ply=N`. No view means `report`. Bad values fall back to the report and a ply clamped to the game. The page stays a game screen (no tab bar on phones, no scrolling on board views).

## Screens

### 20 Game report

- Header line: a chip for the game kind (Quest, Bot, Live, Imported) and "vs {opponent} · {how it ended}".
- Two accuracy rings, viewer first (lime ring for the viewer, pink for the other side), with the names under them. Each ring has the Accuracy InfoHint.
- Phase grades A to F for opening, middle and ending of the viewer's side (accuracy over each third of the game by move count, the same grade bands everywhere).
- Error chips: "1 blunder", "2 mistakes", "1 inaccuracy", with the tile marks.
- MoveTiles for the viewer's whole game, with the legend.
- "Game report" title, then the **turning point** card: the viewer's biggest win% drop, its explanation title and one sentence, with a link into step through at that move. A clean game shows "No mistakes at all".
- Key moments: up to 4 rows (errors, brilliant and great moves) that jump into step through.
- Buttons: **Step through** (caption "See every move and the graph") and **Retry N mistakes** (hidden when there are none).
- While the engine runs: rings and tiles fill in, a progress meter shows "Checking move N of M"; errors offer Retry.
- The badges legend ("What do the badges mean?") and the engine credit stay at the bottom.

### 21 Step through

- Board with the eval bar beside it, step buttons under it (first, back, next, last, flip) and **Next mistake**.
- On the board: the last move's badge on its square, the played move's arrow in its quality color, the best move's arrow in lime, and the explanation's squares outlined. A blunder shakes the board once (`animate-board-shake`).
- Explanation card: "{SAN} is a blunder" with its badge, "+9.8 → +4.0 · you lost most of your edge", the explanation sentence, "The better line" as move chips (the engine's line from the position before), and the arrow legend.
- **Retry this move** (viewer's own errors only) and **Explore from here**.
- The eval graph, Arcade colors, tap to jump.
- The move timeline at the bottom: two rows of tiles (one per player), the current move framed; tapping a tile jumps there.
- Keys: left/right, Home/End.

### 22 Explore

- A cyan chip "Exploring · not part of the game" over the board, so nobody mistakes it for the game.
- Any legal move for either side. "Your line from move N": the game move it branched from, then the explored moves as chips; tapping a chip goes back to it.
- **Engine's top lines**: MultiPV 2 from the in-browser Stockfish, eval chip plus the line in SAN, depth shown, updating as the engine goes deeper. Tapping a line plays its first move.
- A caption explains what the lines are; step buttons walk the explored line; **Back to the game** returns to step through at the move explore started from.
- Share and "play it out vs the bot" from the canvas are left out: neither exists for an arbitrary position yet.

### 23 Retry your mistakes

- The viewer's mistakes and blunders, in game order, at most 5 (the biggest drops when there are more).
- Left: "Retry your mistakes · 2 of 3", "Find a better move", what was played and what happened (from the explanation), whose move it is, and a progress strip with one segment per position.
- Board: the position before the mistake, only the mover's pieces move.
- Right: three try slots, the last try's verdict, **Hint: which piece?** (outlines the best move's piece), **Show me** (plays the best move with an arrow, counts as shown) and **Skip this one**.
- Grading reuses the analysis: the engine's best move passes at once, the game move fails at once, anything else gets one quick engine check from the position after the try and passes when it loses less than an inaccuracy (10 win%). Three misses show the answer.

### 24 Retry results

- "N of M fixed" title with stars: 3 when every position is fixed, 2 for half or more, 1 for at least one, 0 otherwise. Pure helper with tests.
- One card per position: move number, the game move struck through, the move found (or the answer), and "Fixed on the first try", "Fixed on the second try", "Shown" or "Skipped".
- **Try the missed ones again** (when any were missed) and **Back to the report**.

### 34 Phone review and picture-in-picture

- Phones: step through stacks "Move 31 of 44" with a progress bar, the board, the explanation card (title and one sentence), Retry and Explore buttons, and the step buttons at the bottom. The graph and timeline move into a "Moves" sheet. Report and results are plain scrolling pages; board views never scroll.
- Picture-in-picture (about 400x225): the board on the left, "Move N of M", the move's badge and the step buttons on the right; the report shows the two accuracies and the error chips. The route sets `staticData.compact`.

## Explanations

`packages/rules/src/explain` holds a pure helper, documented in its header because Learn reuses it:

- `detectMotifs(fen, uci)`: what playing a move shows: `mate`, `back-rank` (mate by a rook or queen on the king's home rank, the king boxed in by its own pieces), `fork` (one piece attacks two or more pieces it can win: the king, something bigger, or something undefended), `pin` (a bishop, rook or queen lines up a piece in front of the king or a bigger piece) and `hanging` (the move captures material that is free or bigger than the capturer). Each hit carries the move, its SAN, the moving piece, the targets with their squares and piece names, and the squares to highlight.
- `explainMove({ fen, played, best, reply, before, after })`: why a played move cost something. In order: it allowed a mate (or a back-rank mate), it missed a mate, the opponent's best reply wins a hanging piece, forks or pins, the best move would have forked, pinned or taken a free piece, and otherwise the **swing** in win% with chance bands (winning, better, even, worse, losing).
- It returns data only. The web turns it into one or two short sentences (`features/review/explainText.ts`), with tests.
- No language model. Tests are FEN-based, one or more per pattern plus the fallbacks.

## Engine

- `createSearchCollector` and `Engine.search` gain an `onLines` callback with the current lines in MultiPV order whenever one changes, so explore can show both lines as they deepen. Pure parts in `packages/rules/src/engine/uci.ts`, with tests.
- `useEngineLines(fen, { multipv: 2 })` in `lib/engine` runs one search per position (depth 18, capped at a few seconds), cancels when the position changes and shares the app-wide worker.

## Beginner help

New glossary terms: fork, pin, back rank, hanging piece, engine lines. The explanation sentence uses them as `Term`s. InfoHints on accuracy, phase grades, the eval bar, the graph, the top lines and the retry grading. The badge legend sheet stays.

## Testing

- `packages/rules/src/explain`: every motif from a FEN, including near misses (defended pieces, trades, a fork of two pawns, a pin against a smaller piece) and the explanation priority.
- `uci.ts`: MultiPV ordering and `onLines`.
- Web pure helpers: view search parsing, phase grades, retry selection, grading and stars, explanation text.
- Browser: a finished game against the computer, every view at 360x640, 390x780, 1030x583, 1280x720 and 400x225.
