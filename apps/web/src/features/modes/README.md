# Game modes on the web

Every live game is a server session (`sessions.*` tRPC) run by a mode plugin. On the web each mode is one
entry in `registry.tsx`: light metadata (`ModeInfo`) loaded with the app, and its screens (`ModeViewSet`)
loaded lazily the first time one renders. The lobby (`/play`) and the session screen (`/s/$id`) are
generic: they read the registry and render your components.

## Adding a mode

1. Shared types: your mode's shared file augments `ModeConfigs`, `ModeCommands` and `ModeViews` (see
   `packages/shared/src/modes/standard.ts`).
2. Make a folder `features/modes/<mode>/` with:
   - `index.ts` exporting `<mode>Info: ModeInfo<'<mode>'>` (metadata only: no component or board imports,
     so the app shell stays small);
   - `views.ts` exporting `views: ModeViewSet<'<mode>'>` (`SetupForm`, `GameView`, `CompactView`).
3. Add one line to `MODES` in `registry.tsx`: `<mode>: { info: <mode>Info, load: () => import('./<mode>/views') }`.
   The `satisfies` check fails to compile until every ModeId has an entry, and fails if your types don't
   match the shared ones.

Consumers: `modeInfo(id)` for metadata (never loads boards), `modeUi(id)` / `withModeUi(session, …)` for
info plus lazy views (render views inside `Suspense`; the session screen and lobby already do).

## `ModeInfo<M>` + `ModeViewSet<M>` (types.ts)

| Field            | What                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`             | The ModeId.                                                                                                                                                              |
| `label`, `blurb` | Name and a few words for tiles and pickers.                                                                                                                              |
| `illustration`   | An `IllustrationName` (Fluent Emoji 3D).                                                                                                                                 |
| `tint`           | Accent `Tint`, usually your `mode-*` token (`'fourplayer'`, `'bughouse'`, `'handbrain'`, `'vote'`).                                                                      |
| `seatsLabel`     | Badge text: `'1v1'`, `'2v2'`, `'4 players'`, `'Teams'`.                                                                                                                  |
| `start`          | `'challenge'` (exactly two seats, started from a challenge) or `'table'` (waiting table: people sit, host starts).                                                       |
| `defaultConfig`  | Config the setup picker starts from. Must pass the server's `configSchema`.                                                                                              |
| `describeConfig` | Short summary for lists: `'3+2'`, `'No clock'`.                                                                                                                          |
| `howTo`          | Required. `{ intro, steps: { illustration?, title, text }[], tips? }`: the "How to play" sheet (lobby, game header, auto-shown the first time). 3 to 6 plain-text steps: goal, a turn, the special rule, how it ends; tips are strategy basics. |
| `SetupForm`      | `({ value, onChange })`: controlled settings form. Reuse `shared/TimeControlPicker` for clocks.                                                                          |
| `minPlayers?`    | `(config) => number`: fewest seated players before the host can start a table (mirror the server's `minOccupied`). Default: every seat.                                  |
| `GameView`       | `({ session, game, send, Seat, reserve, frame })`: the board and your mode's controls. See below.                                                                        |
| `CompactView`    | `({ session, game, Seat })`: picture-in-picture (~400x225): board, clocks and whose turn it is, nothing else.                                                            |
| `ownsSeats?`     | `true` if `GameView` places `<Seat seatId>` cards itself (several boards, four corners). Otherwise the screen shows the other teams above your view and your team below. |
| `activeSeats?`   | `(session, game) => seatIds` to glow as "their turn". Default: seats whose clock is running (so untimed games need it).                                                  |
| `seatColor?`     | `(seatId) => 'white' \| 'black' \| undefined`: piece-color dot on seat cards.                                                                                            |
| `teamTint?`      | `(team) => Tint`: accent for a team's seat cards. Default: a palette by team order.                                                                                      |
| `teamLabel?`        | `(team) => string`: team display name. Default: the team id capitalized (`'white'` → `'White'`).                                                                   |
| `groupSeatsByTeam?` | `true` when seats within a team are interchangeable (vote chess): the waiting room shows one card per team and "Join <team>" takes that team's first free seat. |

## GameView props

- `session: SessionViewOf<M>`: the whole session for this viewer: `status`, `rev`, `seats` (user, ready,
  connected), `yourSeats` (empty for spectators), `clocks`, `result`, `rematch`, `gameIds`.
- `game: ModeViews[M]`: your mode's projection (never null here). Legal moves only reach the viewer's seats.
- `send(command: ModeCommands[M]): Promise<boolean>`: the screen adds `id` and the current `rev`. Resolves
  `true` when accepted. On rejection the screen already showed a toast; it resolves `false` so you can roll
  back optimistic UI. Commands that must not go stale should carry their own precondition (like the
  standard `ply`) and the server mode should set `ignoresRev`.
- `Seat`: the screen's seat card (avatar, name, clock counting down with server-time correction, turn glow,
  connection, team accent). `<Seat seatId="a" size="sm" />`.
- `frame({ board, controls })` (modes without `ownsSeats`): returns the screen's `GameFrame` with the seats above/below
  (or beside it from 1024px) and your board and controls in between, sized to the space actually left. Return it from
  your GameView and pass the board with `reserve={0} className="w-full"`. The standard mode is the example.
- `reserve` (modes with `ownsSeats`): pixels the screen uses outside your view. Add your own controls' height and pass
  the sum to `Board8 reserve` so the board fits without scrolling. For a measured layout, use `@/boards/GameFrame`
  directly (see `src/ui/README.md`).

The screen handles everything else: waiting/your-move/opponent-left banners, results with celebration,
rematch, replay links, leaving, spectator badge, sounds for win/lose/low time. `Board8` plays move sounds.

## Helpers in `shared/`

- `TimeControlPicker` + `timeControl.ts` (`TIME_PRESETS`, `describeTimeControl`, `categoryOf`).
- `ConfirmButton` now lives in `@/ui/kit/ConfirmButton`.
- `usePendingWrite<V>(basis)` (`pendingWrite.ts`): optimistic command reconciliation. `run(value, () => send(cmd))`
  shows `value` at once; it is retired by its own answer (accepted or refused, so an older reply never
  clears a newer write) or as soon as the server state moves past `basis` (a ply, a vote round). Standard
  uses it for moves; use it for any optimistic command.

`withModeUi(session, (ui, session) => ...)` renders a mode's components for a `SessionView` of any mode.
