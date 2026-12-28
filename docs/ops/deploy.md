# Deploying Rok without losing games

Rok runs as one replica (Recreate strategy, SQLite on a RWO volume), so every deploy stops the server for a few seconds. Games survive a restart: the server saves them on SIGTERM and resumes them on start, frozen until the players are back. Draining first means fewer games are running when it happens. A crash or kill without SIGTERM is fair too: the server writes a heartbeat every 5 s and counts downtime from the last one, so no clock is charged for the outage (a running clock may get back up to 5 s it had used).

## Flow

1. Pre-pull the new image on the node.
2. `POST /drain` on the metrics port of the running pod.
3. Wait until `sum(rok_sessions_live{status="active"}) == 0`, or `liveSessions` in the drain response is 0. Give up waiting after 15 minutes and deploy anyway: running games are saved and resumed.
4. Switch to the new image. Kubernetes sends SIGTERM; the server tells every open page "Rok is updating", saves live games, closes and exits (well within the 30 s grace period; it forces an exit after 20 s).
5. The new pod starts and resumes the saved games. Pages reconnect, see the new version and reload into the same game.

If the deploy fails or is cancelled, `POST /drain?off=1`. A forgotten drain ends by itself. The new pod always starts undrained.

## Drain endpoint

| | |
|---|---|
| Where | metrics port (`METRICS_PORT`, never through the public app), bound to `METRICS_HOST` (default `0.0.0.0`, all interfaces of the pod, so Prometheus can scrape it) |
| Path, method | `POST /drain` |
| Auth | `Authorization: Bearer <DRAIN_TOKEN>` when `DRAIN_TOKEN` is set (recommended), else none. Without the token: `401`, nothing changes. `GET /metrics` needs no token. Also allow only Prometheus and the deploy job to reach the port (NetworkPolicy). |
| Start or extend | `minutes` in the query (`/drain?minutes=20`) or a JSON body (`{"minutes": 20}`). Optional, default 20, capped at 30. The drain ends `minutes` from now; calling again moves the end (idempotent). |
| Cancel | `/drain?off=1` (or body `{"off": true}`). Safe when not draining. |
| Response | `200`, JSON `{"draining": boolean, "until": "<ISO 8601>" \| null, "liveSessions": number}`; `liveSessions` counts games being played right now (waiting tables don't count: they are dropped on restart and can't start while draining) |
| Errors | `400 {"error": "..."}` for a non-numeric or non-positive `minutes` or a body that isn't JSON; nothing changes |
| Expiry | automatic at `until`; the drain is in memory only, so a restart also ends it |

```sh
curl -s -X POST -H "Authorization: Bearer $DRAIN_TOKEN" "http://<pod-ip>:9464/drain?minutes=20"
# {"draining":true,"until":"2026-12-06T14:20:00.000Z","liveSessions":3}
curl -s -X POST -H "Authorization: Bearer $DRAIN_TOKEN" "http://<pod-ip>:9464/drain?off=1"
# {"draining":false,"until":null,"liveSessions":3}
```

## While draining

- Refused with a friendly message (tRPC code `SERVICE_UNAVAILABLE`): new tables, starting a table, challenges, rematches, Winner stays duels (the line waits) and starting a tournament (an arena whose start time comes during the drain starts when it ends).
- Unchanged: running games, games of tournaments already running (arena pairings, round robin rounds), the website, the API and WebSockets.
- Every page shows a small banner: "A short update is coming after your game".

## Metrics

| Metric | Use |
|---|---|
| `rok_draining` | 1 while drained, else 0 |
| `rok_sessions_live{mode, status}` | live sessions; `status="active"` are games being played, `status="waiting"` open tables |
| `rok_websockets_open` | open WebSocket connections |

## Version

The image sets `ROK_VERSION` (build arg, runtime env). The server reports it to clients; a page that reconnects to a different version reloads. Locally it is `dev`.

## Rate limits and client addresses

The server limits calls per user when signed in, else per client address (in memory, reset by a restart; a refused call gets a friendly 429). It reads the address from `X-Forwarded-For`, trusting exactly `TRUST_PROXY_HOPS` proxies (default `1`): set it to the number of proxies in front of the pod that append to that header (ingress, tunnel). Discord's Activity proxy hides players' addresses behind a few shared ones, so per-address limits are generous and the tight ones apply to signed-in users. Per-IP limits at the ingress (connections and requests) are still worth having in front.

Fixed ceilings: WebSocket messages 64 KiB, 40 subscriptions per socket, 20 sockets per signed-in user, 1,000 sockets per address, 10 calls per HTTP batch, 256 KiB tRPC bodies, and 200,000 accepted telemetry events per UTC day.

## Where Rok is used

The server keeps the Discord servers, group DMs and DMs Rok is used in (`discord_communities`, in `chessdc.db` only, never in logs or metrics): each id with its kind (`guild`, `group_dm`, `dm`, `private` for a DM or group DM Discord didn't tell apart, `unknown` for older ids nothing classified), first and last seen, and for servers the name, icon, approximate member and online counts and preferred language, from the bot where it is installed, else the server's public preview (`name_source` `bot`, `preview`, `none`; group DMs take name and size from their interactions). It looks a server up at most once a day, when it is used; a server Rok can no longer see keeps its last name. To print the table: `DATA_DIR=/data node --import tsx apps/server/scripts/communities.ts` (read-only; its output holds names, so keep it out of tickets and chats). Metrics carry counts only: `rok_communities_known{context, name_source}` and `rok_active_communities{window, context}`. `rok_active_servers{window}` keeps its name and labels but now counts only ids known to be servers (it used to count Daily quest group DMs too), so dashboard queries need no change.

## Release announcements

With `ANNOUNCE_RELEASES=1`, the server posts each release's What's new notes (the changelog in `packages/shared/src/changelog.ts`, the same list Settings > About shows) to `#announcements` in the official Rok Discord server, in English, as one short embed with the release date, the notes and a link to `PUBLIC_URL`. `#announcements` is an Announcement channel, so the server also publishes the post to the servers that follow it.

| | |
|---|---|
| Flag | `ANNOUNCE_RELEASES`: `1` posts, `dry-run` only logs what it would post, unset (default) or `0` does nothing. Set `1` only on the live instance, never in development, staging or tests. |
| Credentials | the bot (`DISCORD_BOT_TOKEN`), no webhook or new secret. The bot needs View Channel and Send Messages in `#announcements` (its Rok role has Administrator today). |
| When | once on every start, after migrations and the listen, in the background (a slow or failing Discord never holds up the start). |
| What | every changelog entry not posted yet and released in the last 14 days, oldest first. Older entries are never posted, so a fresh database doesn't post the history again. |
| At most once | each posted entry is recorded in `release_announcements` (`chessdc.db`) before the post goes out. If Discord refuses the post (4xx, for example missing access), the row is removed and the next start tries again. If the answer is lost (network error, Discord 5xx), the row stays and the entry is never retried: check the channel and post it by hand if it's missing. A failed publish is only logged: publish the message by hand in Discord. |
| Logs | `Announced release <id> in #announcements.`; failures log a warning and go to GlitchTip with `job=release-announcement`. |

A release worth announcing adds an entry at the top of the changelog (id = release day, `YYYY-MM-DD`, `.2` for a second release that day) before it ships; the next start of the new image posts it. To post an entry again, delete its row from `release_announcements` and restart.

## Streak reminders

Players can turn on a Discord message before their Daily quest streak ends (Settings, off by default). The server sends them as the bot (`DISCORD_BOT_TOKEN`), once a day at 18:00 UTC, or on start if it was down then; each goes out at most once a day (`daily_reminders.reminded_day`). Discord delivers them only to people who share a server with the bot or added Rok to their account, and who allow direct messages: turning the setting on sends a first message to check, and a refused reminder turns it off again. Other failures log a warning and go to GlitchTip with `job=daily-reminders`.
