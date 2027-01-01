# Rok UI kit

Arcade: deep grape base with a faint 48px grid, white text, loud accents, chunky panels with a 3px ink outline and a solid ink bottom edge, buttons that sink when pressed.
Build screens from these pieces plus Tailwind utilities. Merge classes with `cn()` from `@/lib/utils`.
No new global CSS outside `src/app/theme.css` (the Rubik font face lives in `src/app/fonts.css`).

## Tokens (Tailwind classes)

| Group        | Classes                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces     | `bg-background` (#160c31 with the grid), `bg-card` / `bg-popover` (panel #24154d), `bg-muted` (#1d1142: wells, tracks, inputs), `bg-surface-2`, `bg-surface-3` |
| Ink          | `ink` (#0b0520): 3px outlines, solid bottom edges, chip and clock boxes, and the text color on every bright fill |
| Text         | `text-foreground` (white), `text-muted-foreground` (#b9add9, 7.8:1 on panels) |
| Actions      | `primary` (lime), `secondary` (panel), `accent` (cyan), `destructive` (#ff3b6b), `warning` (orange); each has `-foreground` (ink; white on secondary) and `-edge` (the solid bottom edge) |
| Extras       | `star` (#ffe14d: stars), `pink` (#ff4fd8: live, bot health) |
| Candy        | `candy-*` kept as tint names, all Arcade colors now: `pink`, `coral` (red), `orange`, `yellow` (star), `mint`, `green` (lime), `sky` (cyan), `blue`, `grape` |
| Mode accents | `mode-play` lime, `mode-daily` star, `mode-computer` blue, `mode-fourplayer` star, `mode-bughouse` cyan, `mode-handbrain` orange, `mode-tournament` red, `mode-games` cyan |
| Fonts        | `font-display` (Bungee, one weight: titles and big numbers, **18px and up only**), `font-sans` (Rubik Variable: everything else, default). `font-display` on `text-xs` to `text-base` falls back to Rubik 800 by itself |
| Shadows      | the ink edge `shadow-[0_4px_0_var(--ink)]` for chunky things; `shadow-soft`, `shadow-pop` for floating ones |
| Motion       | `animate-star-pop` (280ms; stagger 120ms with `animationDelay`), `animate-streak-bump` (400ms), `animate-board-shake` (240ms, 3px), `animate-title-slam` (320ms, drops in from above and squashes): each turns into a short fade under reduced motion. Also `animate-float`, `animate-wiggle`, `animate-low-time`, tw-animate-css `animate-in fade-in-0 zoom-in-95` etc. An entrance or pulse must never grow past its box or move it down or right: in a column, panel or list that scrolls, that makes a scrollbar appear while it plays |
| Utilities    | `arcade-panel` (panel color, 3px ink border, 18px radius, 6px ink bottom edge), `arcade-edge` (3px ink border; with `press-3d` the edge is outlined in ink too), `press-3d` (set `[--press-edge:...]`, optional `[--press-depth:3px]`, default 5px), `arcade-label` (Rubik 800, uppercase, 0.04em: labels under 18px), `arcade-title` (Bungee with a 3px ink drop shadow), `board-fit` (square that fits the viewport minus `--board-reserve`) |

Kit components take a `tint` from `TINTS` (`@/ui/kit/tints`): any mode name (`play`, `daily`, `computer`, `fourplayer`, `bughouse`, `handbrain`, `tournament`, `games`) or candy name (`green`, `pink`, `coral`, `orange`, `yellow`, `mint`, `sky`, `blue`, `grape`).
`tintStyle(tint)` sets `--tint` on an element so children can use `bg-(--tint)` or `color-mix(...)` in arbitrary values.

## Primitives (`@/ui/<file>`)

| Component    | Usage                                                                                                                                                                              |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Button       | `<Button variant="primary\|secondary\|quiet\|danger\|accent\|warning\|discord\|ghost" size="sm\|md\|lg\|icon\|icon-sm">Play</Button>`; ink outline and edge, uppercase Rubik labels (`lg` is a Bungee call to action whose label wraps to a second line when it runs out of room); `quiet` is outlined with no edge; `asChild` wraps a `<Link>`. Stacked chunky controls (columns, wrapping rows, multi-row grids) need `gap-y-3`, or `gap-y-4` when an `lg` button is in the stack, because the edge hangs below the box |
| Card         | `<Card><CardHeader><CardTitle>Hi</CardTitle><CardDescription>…</CardDescription></CardHeader><CardContent/>…</Card>`                                                               |
| Badge        | `<Badge variant="default\|primary\|accent\|danger\|warning\|outline\|tint" style={tintStyle('bughouse')}>Team</Badge>`                                                             |
| Avatar       | `<Avatar><AvatarImage src={u.avatarUrl} /><AvatarFallback>{initials(u.name)}</AvatarFallback></Avatar>` (prefer kit `UserAvatar`)                                                  |
| Dialog       | `<Dialog><DialogTrigger asChild><Button/></DialogTrigger><DialogContent><DialogHeader><DialogTitle/>…</DialogHeader></DialogContent></Dialog>`                                     |
| Drawer       | Bottom sheet for phones, same shape as Dialog: `<Drawer><DrawerTrigger/><DrawerContent><DrawerHeader><DrawerTitle/></DrawerHeader></DrawerContent></Drawer>`                       |
| Tabs         | `<Tabs defaultValue="a"><TabsList><TabsTrigger value="a">A</TabsTrigger></TabsList><TabsContent value="a"/></Tabs>`                                                                |
| ToggleGroup  | `<ToggleGroup type="single" value={v} onValueChange={…}><ToggleGroupItem value="5">5 min</ToggleGroupItem></ToggleGroup>` (Radix sends `''` when the active item is clicked again) |
| Tooltip      | `<Tip label="Resign"><Button size="icon">…</Button></Tip>`; full API `Tooltip/TooltipTrigger/TooltipContent` (each Tooltip brings its own provider; keep tooltips out of the shell, use `title` there) |
| DropdownMenu | `<DropdownMenu><DropdownMenuTrigger/><DropdownMenuContent><DropdownMenuItem variant="danger" onSelect={…}/></DropdownMenuContent></DropdownMenu>`                                  |
| Progress     | `<Progress value={60} indicatorClassName="bg-candy-sky" />`                                                                                                                        |
| Skeleton     | `<Skeleton className="h-24" />`                                                                                                                                                    |
| ScrollArea   | `<ScrollArea className="h-64">…</ScrollArea>`                                                                                                                                      |
| Separator    | `<Separator />` / `orientation="vertical"`                                                                                                                                         |
| Input        | `<Input placeholder="Room code" />`                                                                                                                                                |
| Switch       | `<Switch id={id} checked={on} onCheckedChange={setOn} />` with `<label htmlFor={id}>`                                                                                              |
| Slider       | `<Slider label="Sound volume" value={[v]} max={100} step={5} onValueChange={([n]) => setV(n)} onValueCommit={…} />` one thumb, ink track with a lime fill; `label` names the thumb for screen readers                                     |
| Toaster      | Mounted globally; call `toast('Copied!')`, `toast.error(msg)` from `sonner`                                                                                                        |

## Rok kit (`@/ui/kit/<File>` or `@/ui/kit`)

| Component     | Usage                                                                                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Panel         | `<Panel className="p-4">…</Panel>` the Arcade card (like `Card` without its column layout); `glow="primary"` or any tint adds a colored ring and glow (current player, active quest) |
| Chip          | `<Chip tint="primary">Quest #209</Chip>` small uppercase label pill; `tint` is any `Tint` or `primary\|accent\|star\|pink\|warning\|danger` (ink text); no tint = ink chip with muted text |
| Stars         | `<Stars value={2} size="sm\|md\|lg\|xl" animate />` 0 to 3 stars labelled "2 of 3 stars" (`starsLabel(n)`); `animate` pops earned stars in, 120ms apart |
| StreakChip    | `<StreakChip count={7} bump={justGrew} />` flame plus "x7", grey at 0; `bump` plays streak-bump |
| MoveTiles     | `<MoveTiles moves={qualities} legend size="xs\|sm\|md" />` one tile per move (`MoveQuality \| null`, null = not checked yet): lime good, yellow `·` inaccuracy, orange `?` mistake, red `✕` blunder, so color is never the only signal. Screen readers hear "Move 3: Mistake". Pure mapping: `tileLook(q)`, `TILE_LEGEND` |
| Meter         | `<Meter value={hp} max={100} tint="pink" label="Bot health" size="sm\|md" />` rounded ink track with a chunky fill: move budget, progress |
| ModeTile      | Solid tint, ink outline and text: `<ModeTile href="/play?mode=bughouse" title="Bughouse" subtitle="Pass the pieces" illustration="people" tint="bughouse" tag="Team" size="hero\|md\|sm" />` |
| HrefLink      | Router link from a plain string path: `<HrefLink href={\`/g/${id}\`}>…</HrefLink>`. Prefer typed `<Link to>` for registered routes                         |
| UserAvatar    | `<UserAvatar user={u} size="xs\|sm\|md\|lg\|xl" connection="online\|away\|offline" />`                                                                     |
| AvatarStack   | `<AvatarStack users={snapshot.members} total={snapshot.memberCount} max={5} size="sm" />` (names on hover; `total` when `users` is a preview)                                                                              |
| PlayerChip    | `<PlayerChip user={u} color="white" connection="online" />` small inline pill                                                                              |
| PlayerCard    | `<PlayerCard user={u} color="black" connection="online" active={isTurn} cue={cue} subtitle="1520" clock={<Clock ms={ms} running />} />`; `active` is a thin outline for anyone's turn, `cue` (the viewer's own turn) lights it lime |
| TurnCue       | The "your turn" cue, the same in every mode: the viewer's card goes solid lime with "Your move" (or "Pick a piece") and pulses once (`turnCueCard(cue)`, `<TurnCueRing cue />`, `<TurnCueText kind />`), and `<TurnCueEdge cue />` lights the board's bottom edge. Lime means only the viewer; other players' turns get `TURN_OTHER_CARD`. Get the cue from `useTurnCue` (`features/session/turnCue`), which also plays the `yourTurn` chime by the rule in `turnChime.ts` and puts "Your move" in the hidden tab's title |
| SideMark      | `<SideMark color="white" size="xs\|sm\|md" />` king chip in a player's piece color (screen readers: "plays White"); PlayerChip and PlayerCard draw it from `color`. Put it beside every name that has a side: clock bars, seats, replays, minis |
| Clock         | `<Clock ms={remainingMs} running={isTurn} lowMs={20_000} size="sm\|md\|lg" />` Bungee digits in an ink box, lime while running, red when low; counts down locally from the last server value; `formatClock(ms)` for text |
| EmptyState    | `<EmptyState illustration="sleeping" title="No games yet" description="…" action={<Button/>} />`                                                           |
| Celebration   | `<Celebration show={won} title="You won!" subtitle="…" actions={<Button>Rematch</Button>} onDismiss={…} />` full-screen confetti card + win sound; calm with reduced motion. It covers the page, so game screens never use it: they call `useCelebration(show)` (confetti + jingle only) and show the result in a panel beside or under the board, after the final position's pause (`useFinalPause`, `BoardEndMarks` in `features/session`) |
| StatPill      | `<StatPill illustration="fire" value={7} label="day streak" tint="orange" />`                                                                              |
| SectionHeader | `<SectionHeader title="Party modes" illustration="partyPopper" action={<Button size="sm" variant="ghost">See all</Button>} />`                             |
| SearchField   | `<SearchField value={q} onChange={setQ} label="Find someone" />` compact search box with a magnifier (label doubles as placeholder); debounce server searches with `useDebounced` from `@/lib/useDebounced` |
| IconBadge     | `<IconBadge icon={<Swords />} tint="play" size="sm\|md\|lg" />`                                                                                            |
| Illustration  | `<Illustration name="trophy" className="size-16" float />`                                                                                                 |
| ConfirmButton | `<ConfirmButton variant="danger" title="Resign?" confirmLabel="Resign" onConfirm={resign}><Flag /> Resign</ConfirmButton>` asks "are you sure?" in a dialog |
| ExternalLink  | `<ExternalLink href="https://lichess.org/…">Open</ExternalLink>` (works inside Discord's iframe); imperative: `openExternal(url)` from `@/lib/external`      |
| SelectableText | `<SelectableText>{link}</SelectableText>` ink box whose text one tap selects whole: show it in place of a Copy button where `useCanCopy()` is false |
| BrandIcons    | `<DiscordIcon className="size-4" />`, `<GitHubIcon />`: the Discord and GitHub marks (Simple Icons, CC0), only beside links to a Discord server or the repo |
| JoinServerCard | `<JoinServerCard form="card\|row" onJoin={…} onDismiss={…} />` Rok, "Join the Rok server", a Discord Join button that opens the community invite (`COMMUNITY_INVITE`; renders nothing without one) and an X. Screens use `CommunityInvite` / `FirstWinInvite` from `features/community`, which decide when it shows (members, Join, dismissals, not in picture-in-picture) and send its telemetry |

### Beginner helpers

Explain things where they appear. Hover-only tooltips don't exist on phones: use `Tip` only as a desktop extra on icon buttons (with `aria-label`); anything a beginner must learn uses `InfoHint`, `Term` or a visible caption. All of these render nothing in picture-in-picture.

| Component | Usage |
| --- | --- |
| InfoHint | `<InfoHint title="Time control">3+2 means 3 minutes each, plus 2 seconds after every move.</InfoHint>` small "?" next to the thing; tap, click, keyboard focus or hover opens it. Props: `title?`, `label?` (accessible name, default "What's this?"), `side?` |
| Term | `<Term id="stalemate">stalemate</Term>` dotted-underline word showing the glossary definition. Ids come from `GLOSSARY` in `kit/glossary.ts` (unknown ids are a type error; add new words there, one short sentence, no em dashes) |
| HelpSheet | `<HelpSheet open={open} onOpenChange={setOpen} title="Bughouse" illustration="handshake" intro="…" steps={steps} tips={tips} />` bottom sheet on phones, dialog from 640px. `HelpStep = { illustration?, icon?, title, text, terms?: TermId[] }` (`icon` is a custom ReactNode picture; keep mode metadata to `illustration`) |
| HowToPlayButton | `<HowToPlayButton title="Bughouse" illustration="handshake" intro={…} steps={…} tips={…} firstTimeKey="mode:bughouse" size="sm" />` pill that opens a HelpSheet; with `firstTimeKey` it opens by itself once per device while beginner tips are on; `label` changes the text (default "How to play", e.g. "How it works") |
| TipBanner | `<TipBanner id="lobby-first-visit" illustration="sparkles">Tap Play next to a friend to challenge them.</TipBanner>` one sentence plus X; gone once dismissed, hidden when tips are off |
| useTipVisible | `const showing = useTipVisible('bughouse-drops')` from `@/ui/kit/HelpSheet`: true while `<TipBanner id="bughouse-drops">` is on screen, for layouts that make room for it. Never build TipBanner's storage key yourself |
| useFirstTime | `const { first, done } = useFirstTime('review:legend')`: `first` is true until `done()`, only while tips are on and not in PiP |

Settings has "Show tips for beginners" (default on: first-time sheets and banners) and "Reset tips" (shows them all again). The "?" buttons and Terms are never hidden by the switch.

Illustration names (`IllustrationName`, Fluent Emoji 3D): `astonishedFace`, `ballotBox`, `books`, `brain`, `calendar`, `chessPawn`, `clappingHands`, `crossedSwords`, `crown`, `dash`, `dizzyFace`, `fire`, `fourLeafClover`, `gear`, `ghost`, `handshake`, `hourglass`, `key`, `palette`, `partyPopper`, `people`, `raisedHand`, `redHeart`, `robot`, `sleeping`, `sparkles`, `speaker`, `tearsOfJoy`, `tomato`, `trophy`, `wavingHand`.
Add more by dropping the 3D PNG into `src/assets/illustrations`, exporting it from `index.ts` and listing it in `src/assets/CREDITS.md`.

## Boards (`@/boards/Board8`, `@/boards/MoveList`, `@/boards/GameFrame`, `@/boards/themes`)

- `<GameFrame top={<PlayerCard …/>} board={<Board8 reserve={0} className="w-full" …/>} bottom={<PlayerCard …/>} controls={<>…buttons</>} side={<MoveList …/>} />`
  - Use it for any game screen: it fills the viewport below its own top edge (minus the shell's tab bar), measures the player rows and controls, and draws the biggest board that fits. No hand-tuned `reserve`, no scrolling, works at 360px.
  - Picture-in-picture: board on the left at full height, rows and controls stacked beside it (PlayerCard and Clock slim down by themselves). Mark the route `staticData: { compact: true }`.
  - `side` (right) and `left` (left, vertically centered: players, a bot card) are columns beside the board. They show whenever you pass them, never in picture-in-picture, so pass them only when there is room (the session screen uses three columns from about 900px wide) and put that content elsewhere on smaller screens.
  - Capture rails: `rails={railsFor(trays, bottomColor)}` (see Board8's capture trays below) lays each side's captured pieces around the board like on a table, grouped pawns to queens with the lead as a "+3" chip. The board keeps the size it would have without them: the rails go along its left and right edges where there is room sideways, otherwise above and below it as slim rails that take only the height the board leaves over (pieces down to 16px; the board gives up a little only when there is no spare height at all). `fitBoardWithRails` in `@/boards/frameLayout` picks the layout. The opponent's rail starts at the top left, yours at the bottom right. Picture-in-picture keeps just the "+3" beside each row.

- `<Board8 fen={fen} orientation="white" movable={mySide} onMove={(m) => send(m)} lastMove={{from, to}} arrows={[…]} reserve={200} />`
  - Flip board (F) changes only this viewer's perspective. Keep the same player and premove color. Move labels, seats, clocks, captured pieces and the turn cue with the board.
  - `onMove` gets a legal `{from, to, promotion?}`; return false to snap back. Tap or drag; promotion picker built in (`autoQueen` skips it).
  - `legalMoves={['e2e4', 'a7a8q']}` (UCI) narrows play further: only those pieces can be picked up, only those dots show, only those promotions are offered (hand and brain).
  - Premoves: `const premove = usePremove({ fen, myColor, onMove, enabled })` from `@/boards/usePremove`, then `<Board8 … premove={premove} />`. Pass the same `fen` and `onMove` as the board, `myColor` null for spectators, `enabled` false once the game is over. While it's the opponent's turn the player can queue up to five moves, shown as if played on red squares like on chess.com; one plays each time their turn comes if still legal, otherwise it goes with a short red flash and the ones after it go too. Cancel all: right-click or Escape, or a tap elsewhere by touch. A pawn reaching the last row asks for its piece. Off when the "Premoves" setting is off. The pure parts (`premovedFen`, `premoveTargets`, `decidePremove`) are in `@/boards/premove`; the queue every board shares is `@/stores/premoves`. A mode with its own rule for when a premove plays uses `useBoardPremoves`.
  - Drawing (every board): right-click highlights a square, right-drag draws an arrow when let go, Shift, Ctrl and Alt change the color, a left click or a new position clears them. Colors and arrow shapes are chess.com's (`boardDrawing.ts`); a new board spreads `useBoardDrawing().handlers` on its squares and renders `ArrowLayer`.
  - Plays move/castle/check sounds when `fen` advances by exactly `lastMove` (live, or one step forward in a replay); jumps stay silent. `sounds={false}` to mute.
  - Captures play the plain capture sound on the same moves (FourPlayerBoard and ChaosBoard too, through `useChangeFx`). A promoted piece that isn't coming back off a capture rail arcs in from beside the board (about 1 s); none with reduced motion or piece animation off. The Arcade blast effects pack (cosmetic `arcadeBlast`, paid, nobody owns it yet) replaces the plain capture with a blast sized by the piece taken (pawn puff, knight or bishop blast, rook crash with a small board shake, queen orbital strike; an Atomic capture is one 3x3 blast), each with its own sound (`puff`, `blast`, `crash`, `orbital`), and adds a twinkle and `promote` chime on landing. It plays only while the viewer owns it and has it equipped (`effectsPack` in settings, `effectsPackOn`); reduced motion stills its animation but keeps its sounds. Its code is a lazy chunk (`boards/fx/blasts.ts`), transforms and opacity only in a fixed layer, so it never shifts layout or takes input.
  - Capture trays: `const { trays, flights } = useCaptureTrays(initialFen, ucis, { shownPly, source })` from `@/boards/captureTrays` replays the moves (include an optimistic one) into each side's taken pieces and material lead. Pass `flights` to `<Board8 flights={flights} />` and `rails={railsFor(trays, bottomColor)}` to GameFrame (or `frame({ rails })` in a mode's GameView). Only a move that arrives live flies (about 400 ms, in an arc onto the capturer's rail, which opens a slot for it, with a soft clack when sounds are on; a queen won back by promotion flies off the opponent's rail to its square); loading, `shownPly` (stepping through history) and a new `source` (another simul board) never do, and nothing flies with reduced motion or piece animation off. Screens without GameFrame show `<CaptureRail>` (`@/boards/CaptureRail`) themselves, or just `<LeadChip lead={tray.lead} />` in picture-in-picture.
  - `reserve`: pixels of everything else stacked above/below the board, for screens not using GameFrame. The board fills the remaining viewport height, never scrolls the page.
  - Theme and piece animation come from settings.
- `<MoveList sans={sans} current={i} onSelect={setI} className="max-h-64" />` scrolls only itself (give it a bounded height).
- Looking back in a live game: `useMoveViewer(moveCount, { snapBack })` from `@/boards/moveViewer` tracks the shown move (`viewer.viewing`, null = live; `-1` = the start). Pass `current={viewer.current} onSelect={viewer.select}` to the move list. In history, show a read-only board at `positionAt(initialFen, moves, viewing)` in the same orientation, disable premoves and pass `backToLive: viewer.backToLive` to the frame. `snapBack` also returns to live on the next move or takeback.
- Arrow keys: `useMoveKeys(current, last, go)` from `@/boards/moveKeys` gives every board with a move history the same keys as replays: ← → step, ↑ or Home to the start, ↓ or End to the newest move. It leaves the key alone while typing, with Ctrl/Alt/Cmd held, inside a dialog, or when something already handled it (the promotion picker). Replays use `useReplayCursor`, which adds space, F and +/-.

## App hooks and libs

| What     | Where                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Session  | `useSession()` (`status`, `user`, `signIn(returnTo?)`, `signOut()`), `useUser()` on non-public routes                                       |
| tRPC     | `const trpc = useTRPC(); useQuery(trpc.x.y.queryOptions(input))`; loaders get `context.trpc` and `context.queryClient`; `errorMessage(err)` |
| Room     | `useRoom()` → `{ ref, snapshot, status, error }`; website rooms: `useWebRoom.getState().open(code)` / `leave()`                             |
| Layout   | `useLayoutMode()` → `'focused' \| 'pip' \| 'grid'`, `useIsCompact()`                                                                        |
| Sound    | `playSound(name, { rate? })` from `@/lib/sound`. Every sound belongs to one kind with its own switch in Settings, under a master volume (0 is off): **moves** (`move`, `capture`, `check`, `castle`, `clack` for a piece landing on its capture rail, the effects pack's `puff`, `blast`, `crash`, `orbital`, `promote`), **turn** (`yourTurn`), **alerts** (`notify` for challenges, offers and tournament news, `gameStart`, `lowTime` once at 10 s on your clock, `tick` for each of the last 5 s of a Chaos timer, `joined` and `left` for other players at your table), **results** (`win`, `lose`, `draw`, `star` once per star with `rate` stepping up 1, 1.12, 1.24, `streak` when the day streak grows, `oops` for a blunder in review only, never during a live game), **interface** (`click`), **reactions** (`reaction`, someone else's). Howler loads on the first tap. Settings' play buttons use `previewSound(kind)` |
| Confetti | `burstConfetti()` (no-op with reduced motion)                                                                                               |
| Discord  | `isDiscord`, `discordRoom`, `launchPath` (read from the launch URL, available at once) and `await loadDiscordSdk()` / `loadDiscordModule()` from `@/lib/discord`. The SDK is a lazy chunk only Discord downloads: check `isDiscord` before calling, never import `@discord/embedded-app-sdk` directly (types via `import type` are fine) |
| Media    | `useMediaQuery('(min-width: 1024px)')` from `@/lib/useMediaQuery`; element size: `const [ref, { width, height }] = useElementSize()` from `@/lib/useElementSize` |
| Text     | `<Trans>Sign out</Trans>` and `const { t } = useLingui()` from `@lingui/react/macro`; ``msg`…` `` from `@lingui/core/macro` for text outside components. Patterns: AGENTS.md, "Translate text". Current language: `useLingui().i18n.locale`; language names: `LOCALE_NAMES` from `@/lib/i18n/locale` |
| Storage  | `localStore.get/set/remove` from `@/lib/storage`: never throws (blocked storage in iframes, private mode); `set` returns false when it couldn't save |
| Clipboard | `if (await copyText(text)) toast(…)` from `@/lib/clipboard`, called straight from the click: the async API, then a hidden textarea with `execCommand('copy')`; true only if it copied. `useCanCopy()` turns false once the frame forbids `clipboard-write` and the fallback failed too: hide Copy buttons then and show the text in a `SelectableText` |

## Layout rules

- Everything works at **360px** wide. Use one column by default and add columns at `min-[420px]:`, `sm:`, `md:` and up.
- The shell gives you the page column (`max-w-5xl`, 16px padding). Phones and Discord mobile get a bottom tab bar (pages have bottom padding for it); `md` and up get the left rail.
- **Focused view** (Discord desktop): treat like the website.
- **PiP / grid** (~400x225, or any window under 340px tall): the shell hides all chrome. A route that has its own compact view sets `staticData: { compact: true }` and checks `useIsCompact()`; others show the shell's "who's here" summary.
- Routes need a signed-in user unless the destination route itself sets `staticData: { public: true }` (layouts and the root don't count); signed-out visitors see a sign-in card instead, also in PiP. Not-found pages are always shown.
- Copy: short, friendly, plain English, no em dashes. Prefer an illustration or icon over a sentence. Wrap every string players see (`<Trans>`, `t`, `msg`) and leave room for longer words: Turkish runs about 30% longer than English, so let labels wrap instead of fixing widths. A kit component wraps its own built-in text (like InfoHint's "What's this?"); text you pass in as props is yours to wrap.
- Keep the first load small (about 500 kB of JS today): the shell and anything it imports must not pull in zod, the Discord SDK, howler, Radix Menu/Tooltip/Dialog or motion. Import `@rok/shared` with `import type` in shell code; values that a shell module needs (like `roomIdOf`) live in zod-free shared files.
