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
| Where | metrics port (`METRICS_PORT`, served on all interfaces of the pod, never through the public app) |
| Path, method | `POST /drain` |
| Auth | none: only the platform can reach the metrics port |
| Start or extend | `minutes` in the query (`/drain?minutes=20`) or a JSON body (`{"minutes": 20}`). Optional, default 20, capped at 30. The drain ends `minutes` from now; calling again moves the end (idempotent). |
| Cancel | `/drain?off=1` (or body `{"off": true}`). Safe when not draining. |
| Response | `200`, JSON `{"draining": boolean, "until": "<ISO 8601>" \| null, "liveSessions": number}`; `liveSessions` counts games being played right now (waiting tables don't count: they are dropped on restart and can't start while draining) |
| Errors | `400 {"error": "..."}` for a non-numeric or non-positive `minutes` or a body that isn't JSON; nothing changes |
| Expiry | automatic at `until`; the drain is in memory only, so a restart also ends it |

```sh
curl -s -X POST "http://<pod-ip>:9464/drain?minutes=20"
# {"draining":true,"until":"2026-12-06T14:20:00.000Z","liveSessions":3}
curl -s -X POST "http://<pod-ip>:9464/drain?off=1"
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
