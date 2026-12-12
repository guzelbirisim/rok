# Rok: Telemetry

Status: requested by the user on 2026-12-05 ("as much data as possible, in a way that's compatible with Discord"). Storage and dashboards are coordinated with Ops in the `chessdc-handoff` thread.

## Ground rules

These follow from the Discord Developer Policy and from the Discord Activity sandbox.

- **Anonymous by design.**
  - Policy §15: data from Discord's APIs may be used to improve the app only when it is aggregated or de-identified, so that it can't be tied to a person.
  - Policy §16: no profiling of users.
  - So telemetry events never carry:
    - Discord user, server, channel or message ids;
    - names, avatars or chess.com usernames;
    - IP addresses, free text, or anything a person typed.
  - A random session id ties one launch together. It lives in memory only, with no cookie and no localStorage, and is never linked to an account.
- **Aggregates from the database are fine.** The server already stores ids to run features, so numbers like active servers per day or games per mode can be counted from that data. They leave the database only as aggregate numbers.
- **Works inside Discord.**
  - Everything is same origin: the client posts to `/api/telemetry`, which reaches us through the URL Mapping like every other request.
  - No third-party scripts, SDKs or CDNs, and no cookies.
  - Batches go out with `fetch(..., { keepalive: true })`, or `navigator.sendBeacon` when the page is hidden.
- **The user's choice.** Settings gets the switch "Share anonymous usage data", on by default. Turning it off stops all client telemetry. Server-side aggregates are unaffected because they are not personal data.
- **Disclosed.** The Privacy Policy gets a "Usage data" section listing what is collected and how long it is kept, and its "Last updated" date changes. It ships in the same release as telemetry.

## What we collect

All event names and properties come from one allowlist schema in `packages/shared/src/telemetry.ts` (zod). The server drops anything unknown, and properties are enums, booleans, or bucketed numbers.

**Envelope on every event:**
- `name`, client time and `seq`
- `sid`: the random session id
- `v`: the app version (the git sha baked in at build time)
- `surface`: discord or web
- `platform`: from the Discord SDK (desktop or mobile), or the browser family on the web
- `layout`: focused, pip, grid or web
- viewport bucket, rounded to 40 px
- `lang`: the language part only
- `reducedMotion`
- `launch`:
  - normal, play-now (`custom_id`/launch path present) or link;
  - a boolean, not the path.
- `exp`: the room's experiment variants (`{ clockPosition: 'panel' }`), only ids and variants from the registry in `packages/shared/src/experiments.ts`; absent outside rooms.

**Events:**

- **App:**
  - `app_launch`, with timings:
    - navigation start to first paint, LCP and TTFB;
    - Discord SDK ready, auth done and first room snapshot.
  - `screen_view`: the route id (e.g. `/learn/school/$unit/$lesson`), never the params.
  - `app_hidden` and `app_visible`, with durations; `app_hidden` also carries the game on screen (phase, ply bucket, game time) and whether a long task or socket close came in the 10 s before.
  - `app_close` (page unload): the route, time on it and the same game context.
  - `screen_leave`: visible time on the screen, bounce (under 2 s), tap, dead tap and rage tap counts, time to the first interactive tap.
  - `rage_tap`: 3+ taps on one element within 1 s, as the route, the element kind (button, link, control, square, text, image, other) and whether it is interactive.
  - `layout_change`.
  - `fullscreen`.
- **Health:**
  - `client_error`: the error name, a message with ids and numbers masked, a stack hash, the top 5 frames (file:line), and the route id.
  - `ws_state`: connect, close code and reconnect attempt.
  - `rtt_sample`: one per minute.
  - `long_tasks`: a per-minute count.
- **Web Vitals:** `vital` with LCP, INP, CLS, FCP and TTFB (`web-vitals`, loaded lazily after first paint).
- **Play:**
  - `mode_pick`, `setup_change` (mode, time control preset id, color choice);
  - `challenge` (sent, accepted, declined or expired);
  - `table` (opened, started or left);
  - `game_start` (mode, time control preset, number of seats, bot level);
  - `game_end` (mode, reason, the viewer's outcome as win, loss, draw or watching, duration bucket, ply bucket);
  - `keep_playing` (keep or take, by timeout or not);
  - `give_time`, `rematch`;
  - `watch_all` (opened or focused), `simul` (host or friend, number of boards);
  - `chaos` (mutators, format).
- **Daily quest:**
  - `quest_start`;
  - `quest_end` (stars, result, moves bucket);
  - `quest_recap_post`;
  - `quest_play_now`.
- **Learn:**
  - `lesson` (lesson id, started or finished, stars, mistakes bucket);
  - `puzzle` (rating bucket, solved, hint used);
  - `placement` (result bucket);
  - `exercise` (skill, level, passed, score bucket);
  - `openings` (course id, drill result);
  - `endgame` (drill id, result).
- **UI:**
  - `help_open` (howTo, InfoHint or Term id, plus the route and time on it);
  - `setting` (key plus value, for booleans and enums only), with what came just before: the last sound or effect within 60 s (`TELEMETRY_CUES`) and how long ago, the previous route, time on this one, and the game phase;
  - `tip_dismiss`.
- **Achievements:**
  - `achievement_unlock` (achievement id);
  - `cosmetic_equip` (piece set or board theme id).
- **Surveys:**
  - `survey_answer` (survey id, one of that survey's fixed choices);
  - `survey_dismiss` (survey id).

**Server side:**
- Prometheus metrics on a separate internal port:
  - HTTP and tRPC latency and errors by route or procedure;
  - open WebSockets;
  - live sessions by mode, and rooms;
  - engine pool queue length, search time and busy workers;
  - SQLite query time;
  - Discord API calls by route group, with status and rate-limit hits;
  - interactions by type;
  - Daily card posts and edits;
  - event loop lag, memory and GC.
- Client telemetry events are also counted as metrics, using low-cardinality labels only (event name, mode, surface, platform, layout).
- Daily aggregate job from the database:
  - DAU and WAU counts, and active servers;
  - games per mode;
  - quest players;
  - Learn completions.
  It writes numbers only.

## Transport

- The client batches up to 50 events or 10 s, whichever comes first, and flushes on hide and unload.
- Each batch is at most 32 KB and the queue at most 500 events in memory; when the queue is full, the oldest events are dropped.
- When the setting is off, or during tests, no events are created.
- The server, at `POST /api/telemetry`:
  - accepts anonymous and signed-in requests alike, but never reads the auth token for telemetry;
  - is rate limited per connection;
  - validates against the schema and answers 204;
  - never logs the body.

## Storage (decided with Ops)

Pending Ops' answer. The options in order of preference:
1. Ops' existing stack: Prometheus for metrics and alerts, Grafana for dashboards, plus a durable event store for raw events with 90-day retention (ClickHouse or Postgres if Ops runs one).
2. No event store on Hisar: raw events go to a separate SQLite file `telemetry.db` on Rok's volume. A nightly job trims it to 90 days, and Grafana reads aggregates through the metrics endpoint.

Raw events are never written to Loki, whose 72-hour retention is too short.

## Out of scope

- Session replay, mouse tracking and fingerprinting.
- Any third-party analytics service.
