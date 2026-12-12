# Rok telemetry: questions and how to read them

Each question maps to the events that answer it. Ops turns this list into a weekly findings report (anomalies against the previous weeks). Events are in Loki, `{cluster="dev", namespace="rok-preview", stream="telemetry"} | json`; the schema is `packages/shared/src/telemetry.ts`, the dashboards are in `docs/ops/grafana/` (behaviour questions: `rok-behaviour.json`).

Everything is anonymous: a random per-launch `sid`, no user, Discord or server ids, no free text, enums and bucketed numbers only. There is no persistent install id, so "did this player come back" can't be answered.

Numbers are buckets (the largest edge at or below the value, see `MS_EDGES`, `SECONDS_EDGES`, `COUNT_EDGES`), so sums and medians are lower bounds. Compare a week with the weeks before it, and look at shares rather than raw counts, since traffic changes.

## Discomfort

| Question | Events | How to read it |
|---|---|---|
| Is a sound or effect too loud or too much? | `setting` with key `volume` (low values), `soundCategory` (`<kind>:off`), `pieceAnimation` false, `reactions` false; fields `cue`, `cueAgo` | Share of turn-downs with `cueAgo` ≤ 5000 per `cue`. A cue that shows up far more often than its share of play is the suspect. `from` says which screen they came from (usually a game, `/s/$id`). |
| Does it depend on the time of day? | the same, by hour (TSİ) | A late-night peak in sound turn-downs is expected; a daytime one is not. |
| Do players switch effects off mid-game? | `setting` with `phase` = `playing` | Rising share means something in games bothers people enough to leave the board for Settings. |

## Friction

| Question | Events | How to read it |
|---|---|---|
| Is something tapped again and again because it doesn't answer? | `rage_tap` (route, target, interactive) | `interactive: true` on a button: slow or unclear feedback. `interactive: false`: it looks tappable but isn't. `square` bursts can be normal piece selection; compare with last week. |
| Do players tap things that do nothing? | `screen_leave.deadTaps` per route | Per visit, against the route's own history. A jump after a deploy points at that release. |
| Which screens are left at once? | `screen_leave.bounce` per route | Bounce rate per route. High on a screen people pick on purpose (a mode, a lesson) means it confused or disappointed them. |

## Abandonment

| Question | Events | How to read it |
|---|---|---|
| When do players leave games? | `app_hidden` and `app_close` with `phase` = `playing`; `plies`, `gameTime` | Bars by `plies` and `gameTime`. A peak early in games (few plies) is a different problem from one late in long games. |
| Is it our fault? | the same, `lag`, `wsDrop` | Share with `lag` (a long task in the 10 s before) or `wsDrop` (a socket close in the 10 s before). Rising means performance or connection drives people away. Cross-check `long_tasks`, `ws_state` and `rtt_sample`. |
| Do games end or get dropped? | `game_end` (outcome, reason) vs `game_start` by mode | Starts without ends per mode. |

## Confusion

| Question | Events | How to read it |
|---|---|---|
| Where do players need help? | `help_open` by `route`, `kind`, `id` | Many opens of one InfoHint or Term point at a concept that needs a better explanation in place. |
| How long until players do something on a screen? | `screen_leave.firstTap` per route | Median per route against its history. A slower first tap after a change means the screen got harder to read. |
| Do games feel confusing? | `survey_answer` (gameFeel) | Share of `confusing` and `slow` by mode. |

## Experiments

Every event carries `exp` (the room's experiment variants) when one is active. Split any of the shares above by `exp` to compare arms. None is active today.
