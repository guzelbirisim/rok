# Rok daily quest (redesign part 2)

- Date: 2026-12-04
- Status: building on `feat/arcade-launch`
- Parent: `2026-12-03-rok-arcade-redesign-design.md` (its "Decisions parts 2 to 4 rely on" are binding)
- Canvas: 01-04, 25-29, 37, 39 in `.tmp/rok-design/`

## Screens

| Canvas | When | What |
|---|---|---|
| 02 First time | signed out, or `today.questsPlayed === 0`, until "Let's go" | three steps (one quest per server, win in 60, keep the streak), who already cleared it |
| 01 Before you play | today not started | title "Topple the bot", board preview, Today's party (left), bot card with health and goals (right), Start quest |
| 37 First quest in a server | Discord server room, nobody in it has finished or started today, server streak 0 | "Be the first in this server", empty podium, server streak 0 |
| 03 Playing | attempt in progress | left: moves `14/60` with the move budget Meter and "stars on track"; right: bot card (health Meter, last reply), your time, Give up; party chips under the board on wide screens |
| 04 Victory | attempt won | title-slam "Victory!", Stars (star-pop, one `star` sound per star, pitch steps up), moves and time, MoveTiles, streak `xN -> xN+1` (streak-bump, `streak` sound), Share, Replay, Post recap, podium |
| Out of moves | attempt failed | same layout, "Out of moves" or "Not today", 0 stars, tiles, come back tomorrow countdown |
| 27-29 Phone | under `md` | stacked versions of 01, 03, 04 (the tab bar hides while playing) |
| 25 PiP | `useIsCompact()` | board left; quest number, streak, moves, budget Meter, stars on track, "Your move · 2:31" right |

Today's party = the day's board in scope: the Discord server when the room has one, else everyone. Rows show name and status (Clear, Missed, In play). Results stay hidden until you finish (below). The canvas shows channel names (#friday-night); the server only knows ids, so copy says "this server".

Beginner help: InfoHints on stars, bot health, the move budget, the server streak and the tiles legend; existing Terms (checkmate, draw, material).

## Shared (`packages/shared`)

- New `quest.ts`, zod-free: `QUEST_STAR_MOVES = [25, 40, 60]`, `questStars(status, playerMoves)` (3 at 25 or fewer, 2 at 40, 1 at 60, 0 for a miss), `starsOnTrack(playerMoves)` (stars a win on the next move would earn, and moves left before that drops), `MoveQuality` (the classifier's names).
- `daily.ts`, additive fields:
  - `DailyAttemptView`: `stars`, `quality: MoveQuality[] | null` (one per player move, null until tagged), `botHealth` (0-100, the bot's win chance from its last honest look).
  - `DailyToday`: `questsPlayed`, `botHealth` (from the seed eval).
  - `DailyLeaderboard`: `revealed`, `playing: PublicUser[]`, `serverStreak: DailyServerStreak | null`. Entries become `{ rank: number | null, user, status, result: DailyEntryResult | null }`.
  - New `DailyStarBoard`, `DailyStarEntry`, `DailyHistory`, `DailyHistoryDay`, `DailyServerStreak`, and their input schemas.

## API (`daily` router)

| Procedure | Change |
|---|---|
| `today` | adds `questsPlayed`, `botHealth`; attempt views carry `stars`, `quality`, `botHealth` |
| `leaderboard({ scope, number? })` | hidden results: until the caller finished that day, `revealed` is false and entries carry names and status only (`rank` and `result` null, finishing order). A past day the caller can no longer play is revealed. Adds `playing` and the guild's `serverStreak`. |
| `starBoard({ scope, period: 'week' \| 'all', weeksAgo? })` | new. Stars per player, Monday to Sunday UTC (or all time). Sort: stars, wins, fewer moves in wins, user id. Today's results count only once the caller finished today. Rows carry each player's day streak. |
| `history({ days? })` | new. Your days newest first (won, failed, playing, missed, today) with stars, plus quests, total stars, streak and best streak. |
| `recapUrl({ number })` | new. Signed image URL for the caller's scope, only when that day is revealed to them. |
| `postRecap({ number, room })` | new. The bot posts the recap PNG into the room's Discord channel, like `share.postGame` (verified room, cooldown, friendly bot-missing error). Player-triggered only, no automation. |

Raw route `GET /api/daily/:number/recap.png?g=<guild or 'global'>&sig=<hmac>`: an 800x418 PNG like canvas 26, rendered with `@resvg/resvg-js` like `board-image.ts`. The key is `HMAC(SESSION_SECRET, 'daily-recap')`; it signs only `number` and the scope, compared in constant time. Missing or bad signature is 404.

Server streak: days in a row on which at least one server member (`daily_guild_members`) won, counting back from today; today not yet won doesn't break it. `since` is the run's first day.

## Move quality (server)

- `modules/daily/quality.ts`: a serial background tagger. When an attempt finishes it queues the attempt; it evaluates every position of the game (`depth 12`, `multipv 1`) through the engine pool with owner `daily-quality` and `priority: 'low'`, runs `reviewMoves` from `@rok/rules`, and stores the player's moves' classifications. Game-over positions are scored locally (mate 0, draw 0).
- Restart recovery: on start, finished attempts with `quality IS NULL` are queued.
- Busy engine: retried with backoff; a closed engine or database stops the tagger quietly.
- Engine pool gains `SearchOptions.priority?: 'low'`: low jobs run only when no normal job waits, unless the oldest has waited `lowPriorityAgeMs` (default 5 s), which bounds starvation. Caps, `maxWaitMs`, `EngineBusyError` and abort are unchanged.

## Data (additive only)

`daily_attempts` gains two nullable columns: `quality` (space-separated classification per player move) and `bot_cp` (the bot's last resign-check score in centipawns from its side, mate as +-10000). No new tables; streaks and boards come from `daily_attempts` and `daily_guild_members`.

## Sounds (canvas 39)

`star` (rising chime, played once per star at rising rate), `streak` (whoosh plus crackle), `oops` (short low wobble, for the review, never in a live game). Synthesized in `scripts/synth-sounds.mjs`, quiet peaks, CC0 like the rest. `playSound(name, { rate })` gains an optional rate.

## Share text

`Rok daily quest #7 ⭐⭐⭐ Cleared in 23 moves · 3:48 🔥8`, `Rok daily quest #7 ❌ Out of moves (60)`. Stars come from `questStars`.

## Tests

- `quest.test.ts`: star bounds (25/26, 40/41, 60, fails), stars on track.
- Engine pool: low jobs wait behind normal ones, age into the queue after `lowPriorityAgeMs`, abort while queued.
- Daily service (FakeEngine, fake clock): quality tagging after a finish and on restart; hidden-then-revealed leaderboard; server streak (gaps, today pending, other servers ignored); weekly stars (week bounds, hidden today, guild scope); history; share text.
- Recap route: valid, invalid and missing signatures; `recapUrl` refuses days the caller can't see.
- Web: pure helpers for screen choice, stars on track text and party rows.
