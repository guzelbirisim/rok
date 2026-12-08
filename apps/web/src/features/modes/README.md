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
| `tint`           | Accent `Tint`, usually your `mode-*` token (`'fourplayer'`, `'bughouse'`, `'handbrain'`).                                                                                 |
| `seatsLabel`     | Badge text: `'1v1'`, `'2v2'`, `'4 players'`, `'Teams'`.                                                                                                                  |
| `start`          | `'challenge'` (exactly two seats, started from a challenge) or `'table'` (waiting table: people sit, host starts).                                                       |
| `defaultConfig`  | Config the setup picker starts from. Must pass the server's `configSchema`.                                                                                              |
| `describeConfig` | Short summary for lists: `'3+2'`, `'No clock'`.                                                                                                                          |
| `howTo`          | Required. `{ intro, steps: { illustration?, title, text }[], tips? }`: the "How to play" sheet (lobby, game header, auto-shown the first time). 3 to 6 plain-text steps: goal, a turn, the special rule, how it ends; tips are strategy basics. |
| `SetupForm`      | `({ value, onChange })`: controlled settings form. Reuse `shared/TimeControlPicker` for clocks.                                                                          |
| `minPlayers?`    | `(config) => number`: fewest seated players before the host can start a table (mirror the server's `minOccupied`). Default: every seat.                                  |
| `GameView`       | `({ session, game, send, Seat, wide, frame })`: the board and your mode's controls. See below.                                                                          |
| `CompactView`    | `({ session, game, send, Seat })`: picture-in-picture (~400x225): board, clocks and whose turn it is, nothing else. It runs the same move and premove hooks as `GameView`, so a premove queued there plays in PiP too. |
| `ownsSeats?`     | `true` if `GameView` places `<Seat seatId>` cards itself (several boards, four corners). Otherwise the screen shows the other teams above your view and your team below. |
| `activeSeats?`   | `(session, game) => seatIds` to glow as "their turn". Default: seats whose clock is running (so untimed games need it).                                                  |
| `yourTurn?`      | `(session, game) => { kind: 'move' \| 'pick', quiet? } \| null`: what the viewer has to do now, for the "your turn" cue (lime card, board edge, chime, tab title). Default: `move` while one of the viewer's seats is active. Hand and brain gives the brain `pick` and the hand `move`; Chaos skips the draft. `quiet` skips the chime when another alert already sounds. |
| `seatColor?`     | `(seatId) => 'white' \| 'black' \| undefined`: piece-color dot on seat cards.                                                                                            |
| `teamTint?`      | `(team) => Tint`: accent for a team's seat cards. Default: a palette by team order.                                                                                      |
| `teamLabel?`        | `(team) => string`: team display name. Default: the team id capitalized (`'white'` → `'White'`).                                                                   |
| `groupSeatsByTeam?` | `true` when seats within a team are interchangeable (a simul's guests): the waiting room shows one card per team and "Join <team>" takes that team's first free seat. |
| `home?`             | `'chaos'` for modes offered only in the Chaos tab (`/chaos`); default `'play'` lists the mode in `/play`'s picker. |
| `reasons?`          | Result reasons the mode adds, as the words after "White wins" (`{ explosion: 'by blowing up the king' }`); the result panel uses them before the shared ones. |
| `canRematch?`       | `(session) => boolean`: whether the result panel offers Rematch (default always; Winner stays duels say no). |
| `replays?`          | `false` when the mode's stored games can't be replayed on a board: the result panel hides Replay and Review. |
| `ReplayView?`       | The replay screen for the mode's stored games (`/games/$id`), as `lazy(() => import('./XReplay'))`. Props: `{ game, replay }`, where `replay` is the mode's `GameReplay` (typed through `ModeReplays` in shared `games.ts`; null for games stored before it). The server side stores it by returning `replay` from `records()`. Build it from `features/replay`: `useReplayCursor`, `ReplayControls` (play, step, scrub bar, speed; keys), `ReplayResultCard`, `ReplayPlayerRow`, `CompactReplay`, `ShareActions chess={false}`. With it the result panel and history show Replay but no Review. |
| `reviews?`          | `true` with a `ReplayView` whose stored games are still plain chess (Hand and brain): Review stays offered. |
| `statusText?`       | `(session, game) => string \| null`: the status chip's words instead of "Your move"/"Live" while the game is on (Chaos drafts: "Draft: pick your army"). |
| `tableNote?`        | `(session) => MessageDescriptor \| null`: one line under a waiting table's status, written with ``msg`…` `` (Bughouse 2v1: who plays both boards). |

## GameView props

- `session: SessionViewOf<M>`: the whole session for this viewer: `status`, `rev`, `seats` (user, ready,
  connected), `yourSeats` (empty for spectators), `clocks`, `result`, `rematch`, `gameIds`.
- `game: ModeViews[M]`: your mode's projection (never null here). Legal moves only reach the viewer's seats.
- `send(command: ModeCommands[M]): Promise<boolean>`: the screen adds `id` and the current `rev`. Resolves
  `true` when accepted. On rejection the screen already showed a toast; it resolves `false` so you can roll
  back optimistic UI. Commands that must not go stale should carry their own precondition (like the
  standard `ply`) and the server mode should set `ignoresRev`.
- `Seat`: the screen's seat card (avatar, name, clock counting down with server-time correction, turn glow,
  connection, team accent). `<Seat seatId="a" size="sm|md|lg|tile" title="mira + lou" subtitle="4 points" bar />`.
- `wide`: true when the screen lays the game out in three columns (players, board, moves), false when stacked (phones).
- `frame({ board, controls, moves, top, bottom, left, side, rails })`: returns the screen's `GameFrame`, sized to the space
  actually left, with the game's title, status and result added. Return it from your GameView and pass the board with
  `reserve={0} className="w-full"`. Without `ownsSeats` the screen places the seats itself (standard is the example);
  with it, pass your own `top`/`bottom` rows (both layouts) and `left`/`side` columns (wide only). `rails`
  (`railsFor(useCaptureTrays(…).trays, bottomColor)`, see the UI README) lays each side's captured pieces around the board.

The screen handles everything else: waiting/your-move/opponent-left banners, results with celebration,
rematch, replay links, leaving, spectator badge, sounds for win/lose/low time. `Board8` plays move sounds.

When a game ends with a move on the board (`endedOnBoard` in `session/finalPosition.ts` lists the reasons; add yours
there), the screen holds the final position for 2.5 s before the result shows in the controls slot, never over the
board. Your views mark the result on the board itself: `<BoardEndMarks fen orientation outcome />` in an 8x8 board's
`overlay` (red mated king, gold winner, a small badge), `<CenterEndBadge result={session.result} />` over other boards,
and `<CompactResult />` in the picture-in-picture column beside the board.

## Helpers in `shared/`

- `TimeControlPicker` + `timeControl.ts` (`TIME_PRESETS`, `describeTimeControl`, `categoryOf`).
- `ConfirmButton` now lives in `@/ui/kit/ConfirmButton`.
- `usePendingWrite<V>(basis)` (`pendingWrite.ts`): optimistic command reconciliation. `run(value, () => send(cmd))`
  shows `value` at once; it is retired by its own answer (accepted or refused, so an older reply never
  clears a newer write) or as soon as the server state moves past `basis` (a ply, a rev). Standard
  uses it for moves; use it for any optimistic command.

`withModeUi(session, (ui, session) => ...)` renders a mode's components for a `SessionView` of any mode.
