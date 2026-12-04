# Rok: Keep playing after a flag, and Give time

Status: agreed with the user on 2026-12-04. Tester feedback: a game between friends shouldn't end just because a clock ran out.

## Behavior

### Out of time
Applies to Classic, Hand and brain and Bughouse. It does not apply to tournament games (Arena, Round robin), 4 Player Chess (a flag knocks out one army and play goes on) or Vote chess (no clocks).

1. When a side's clock hits zero, check the existing flag outcome first. If the other side can't mate (insufficient material), the game ends as a draw, as it does today. No offer.
2. Otherwise the game **pauses**: all clocks stop and nobody can move. The session gets a pending flag `{ flagged: <clock key or team>, decideBy: <deadline> }` with a 30 s deadline.
3. **The would-be winners** (in Bughouse, either player of the winning team; the first answer counts) see an overlay on the board:
   - Title: "Time's up for {name}"
   - **Take the win** ends the game with the normal timeout result.
   - **Keep playing** gives the flagged side 2:00 on its clock, clears the pending flag, and restarts the clocks exactly as they were running before.
   - A 30 s countdown. If nobody answers, they take the win.
4. **The flagged side** sees "Out of time. {name} can let you keep playing." with the countdown.
5. **Spectators** see "Out of time. Waiting for {name}."
6. This can happen any number of times in one game.
7. The pending flag survives a server restart. Resume shifts `decideBy` by the downtime, just like clocks.

### Give time
- During a live timed game of those three modes (not tournaments), each player has a small "+30 s" button next to the opponent's clock. In Bughouse it's next to the opponent on your own board.
- It adds 30 s to that clock. Everyone sees a short toast: "+30 s from {name}".
- Rate limit: one gift per player every 3 s.
- Hidden in PiP. A Term or InfoHint explains it once.

## Engine shape (decided)
- The pending flag and give time are **session-level** features in `SessionService`, not per-mode commands. Modes opt in with a small flag on `Mode`, e.g. `keepPlaying?: { teamOfClock(key): TeamId }` or similar. A mode that doesn't opt in keeps today's behavior.
- **New tRPC procedures in `sessions`:**
  - `decideFlag({ id, keep: boolean })`, rejected unless the caller is on the winning side and a flag is pending.
  - `giveTime({ id })`
- **While a flag is pending:**
  - `command` rejects moves with a clear message.
  - The deadline is scheduled through the existing `nextEvent`/`schedule` path.
  - `SessionView` exposes the pending flag (`flagPending: { flagged, decidedBy: TeamId[], deadlineAt } | null`) so every client can render the overlay.
- **Clock edits** go through a helper in `sessions/clocks.ts`, e.g. `addTime(clocks, key, ms, now)`. History records nothing special; the game simply continues.
- **Tests:** fake time for flag → pending → keep → clock resumes with 2:00; pending → deadline → timeout result; take the win; insufficient material → immediate draw; tournament game → immediate end; restart while pending; give time and its rate limit; Bughouse team decides.

## UI
- The overlay uses Board8's `overlay` slot (Bughouse: the board where the flag happened, with a banner on the partner board) and Arcade buttons (lg primary "Keep playing", secondary "Take the win").
- Copy: short and friendly, no em dashes.
- Layouts: no new scrolling at 360x640, 1030x583, 1260x555 or 1280x720. In PiP the compact view shows "Paused" and the decision buttons as icon buttons with labels.
