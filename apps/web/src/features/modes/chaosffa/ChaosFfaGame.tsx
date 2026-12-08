import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ArmyId, OutReason } from '@rok/rules/chaos';
import type { ChaosFfaView } from '@rok/shared';
import { ArmchairIcon, FlagIcon, SkullIcon, TimerIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { ChaosBoard } from '@/boards/ChaosBoard';
import { ARMY_COLORS } from '@/boards/fourPlayerGeometry';
import { cn } from '@/lib/utils';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { type TurnCue, TurnCueRing, turnCueCard } from '@/ui/kit/TurnCue';
import { ChaosCompactBoard, DraftCompact } from '../../chaos/CompactParts';
import { DraftPoolPanel, useDraftScreen } from '../../chaos/DraftScreen';
import { ARMY_NAMES, mutatorsLabel } from '../../chaos/labels';
import { MutatorChips } from '../../chaos/MutatorChips';
import { draftSeatLine } from '../../chaos/seats';
import { useChaosPlay } from '../../chaos/useChaosPlay';
import { useCountdown, useCountdownTicks } from '../../chaos/useCountdown';
import { CenterEndBadge } from '../../session/FinalMarks';
import { CompactResult } from '../../session/ResultPanel';
import { useSeatContext } from '../../session/Seat';
import { PlayerLabel } from '../fourplayer/ArmyBadge';
import { RESIGN_BUTTON } from '../shared/GameActions';
import type { CompactViewProps, GameViewProps } from '../types';

type FfaArmy = 'red' | 'blue' | 'yellow' | 'green';
const FFA_ORDER: readonly FfaArmy[] = ['red', 'blue', 'yellow', 'green'];
const isFfaArmy = (army: ArmyId): army is FfaArmy => FFA_ORDER.includes(army as FfaArmy);
const colorOf = (army: ArmyId) => (isFfaArmy(army) ? ARMY_COLORS[army] : '#a3a3b5');

const OUT_TEXT: Record<OutReason, MessageDescriptor> = {
  kingCaptured: msg`King taken`,
  exploded: msg`Blown up`,
  stalemated: msg`No moves left`,
  resigned: msg`Resigned`,
  timeout: msg`Out of time`,
  abandoned: msg`Left the game`,
};

/** You at the bottom; spectators from the first army's side. */
const bottomOf = (game: ChaosFfaView): ArmyId => game.you ?? game.config.armies[0] ?? 'red';

/** Seated armies clockwise from the bottom one. */
function seatOrder(game: ChaosFfaView): ArmyId[] {
  const armies = game.config.armies;
  const start = Math.max(0, armies.indexOf(bottomOf(game)));
  return [...armies.slice(start), ...armies.slice(0, start)];
}

export function ChaosFfaGame(props: GameViewProps<'chaosffa'>) {
  return props.game.phase === 'draft' && props.game.draft ? <FfaDraft {...props} /> : <FfaPlay {...props} />;
}

function FfaDraft({ game, send, Seat, wide, frame }: GameViewProps<'chaosffa'>) {
  const { t } = useLingui();
  const draft = useDraftScreen(game, send, bottomOf(game));
  const order = seatOrder(game);
  const chips = <MutatorChips mutators={game.config} rolled={game.rolled} />;
  if (wide) {
    return frame({
      board: draft.board,
      top: draft.status,
      left: (
        <>
          {chips}
          {order.map((army) => (
            <Seat key={army} seatId={army} size="md" bar subtitle={t(draftSeatLine(game, army))} />
          ))}
        </>
      ),
      side: (
        <div className="flex flex-1 flex-col justify-center gap-3">
          <DraftPoolPanel pool={draft.pool} actions={draft.actions} />
        </div>
      ),
    });
  }
  return frame({
    board: draft.board,
    top: (
      <div className="flex flex-col gap-2">
        {chips}
        {draft.status}
      </div>
    ),
    bottom: draft.pool,
    controls: draft.actions,
  });
}

/** The 30 second move timer: whose move, how long is left. */
function MoveTimer({ game }: { game: ChaosFfaView }) {
  const { t } = useLingui();
  const seconds = useCountdown(game.deadlineAt);
  const turn = game.board?.turn;
  useCountdownTicks(seconds, !!turn && turn === game.you);
  if (!turn || seconds === null) return null;
  const army = t(ARMY_NAMES[turn]);
  return (
    <div className="flex min-w-0 items-center gap-2" style={{ '--army': colorOf(turn) } as CSSProperties}>
      <TimerIcon className="size-4 shrink-0 text-(--army)" aria-hidden />
      <span className="arcade-label min-w-0 text-xs leading-tight text-balance">
        {turn === game.you ? t`Your move` : t`${army} to move`}
      </span>
      <Meter
        value={seconds}
        max={30}
        tint={seconds <= 5 ? 'danger' : 'star'}
        label={t`Seconds left for this move`}
        size="sm"
        className="min-w-12 flex-1"
      />
      <span className="arcade-label w-7 shrink-0 text-right text-sm tabular-nums">{seconds}s</span>
      <InfoHint title={msg`30 seconds a move`} side="top">
        <Trans>Every move has its own 30 second timer. If it runs out, a random move is played for that player.</Trans>
      </InfoHint>
    </div>
  );
}

/** One or two short words: a phone's corner card is about 7 letters wide. */
const CORNER_OUT_TEXT: Record<OutReason, MessageDescriptor> = {
  kingCaptured: msg({ message: 'King lost', context: 'Chaos army status' }),
  exploded: msg({ message: 'Blown up', context: 'Chaos army status' }),
  stalemated: msg({ message: 'No moves', context: 'Chaos army status' }),
  resigned: msg({ message: 'Resigned', context: 'Chaos army status' }),
  timeout: msg({ message: 'Time up', context: 'Chaos army status' }),
  abandoned: msg({ message: 'Left', context: 'Chaos army status' }),
};

/** A small badge in each army's cut corner: its color, who plays it ("You" for yours), and why it's out. */
function ArmyCorner({
  army,
  out,
  turn,
  cue,
  player,
  you,
}: {
  army: ArmyId;
  out: OutReason | null;
  turn: boolean;
  /** The viewer's turn cue, on their own corner. */
  cue: TurnCue | null;
  player: string;
  you: boolean;
}) {
  const { t } = useLingui();
  return (
    <div
      style={{ '--army': colorOf(army) } as CSSProperties}
      className={cn(
        '@container relative grid size-full place-items-center rounded-xl border-3 border-ink bg-[color-mix(in_oklab,var(--army)_30%,var(--card))] py-[6%] text-center transition-shadow',
        cue
          ? [turnCueCard(cue), 'shadow-[0_0_0_3px_var(--primary),0_0_26px_color-mix(in_oklab,var(--primary)_60%,transparent)]']
          : turn && 'border-(--army) shadow-[0_0_0_3px_var(--army),0_0_22px_-2px_var(--army)]',
        out && 'bg-surface-3 opacity-80',
      )}
    >
      {cue && <TurnCueRing cue={cue} />}
      <PlayerLabel army={t(ARMY_NAMES[army])} turn={cue ? t`Your move` : undefined} player={player} you={you} out={!!out} points={null} />
      {out && (
        // At most two lines, so a long word in some language can't spill past the card.
        <span className="arcade-label flex max-w-full items-center justify-center gap-[4%] px-[4%] text-[length:max(8px,11cqw)] leading-tight">
          <SkullIcon className="size-[1.2em] shrink-0 @max-[5.5rem]:hidden" aria-hidden />
          <span className="line-clamp-2 min-w-0 break-words hyphens-auto">{t(CORNER_OUT_TEXT[out])}</span>
        </span>
      )}
    </div>
  );
}

/** The corner of the army nobody plays (3 players): a dashed, muted card so the gap reads as on purpose. */
function EmptyCorner({ army }: { army: FfaArmy }) {
  const { t } = useLingui();
  return (
    <div className="@container grid size-full place-items-center rounded-xl border-3 border-dashed border-muted-foreground/45 bg-surface-3/40 text-center text-muted-foreground">
      <span className="flex w-full min-w-0 flex-col items-center gap-[3%] px-[2%]">
        {/* A phone's corner is too small for the icon and both lines. */}
        <ArmchairIcon className="size-[max(12px,22cqw)] opacity-70 @max-[5.5rem]:hidden" aria-hidden />
        <span className="max-w-full font-display text-[length:max(9px,13cqw)] leading-tight font-semibold text-balance">
          <Trans>Empty seat</Trans>
        </span>
        <span className="max-w-full truncate font-display text-[length:max(8px,11cqw)] leading-tight font-semibold opacity-70">
          {t(ARMY_NAMES[army])}
        </span>
      </span>
    </div>
  );
}

function FfaPlay({ session, game, send, Seat, wide, clocks, frame }: GameViewProps<'chaosffa'>) {
  const { t } = useLingui();
  const bottom = bottomOf(game);
  const order = seatOrder(game);
  const play = useChaosPlay(session.id, game, send);
  const outOf = (army: ArmyId) => game.board?.armies.find((a) => a.id === army)?.out ?? null;
  const myOut = game.you ? outOf(game.you) : null;
  const playing = game.you !== null && session.status === 'active' && !myOut;
  const { cue } = useSeatContext();
  const subtitle = (army: ArmyId) => {
    const out = outOf(army);
    if (out) {
      const why = t(OUT_TEXT[out]);
      return t`Out · ${why}`;
    }
    return game.board?.turn === army ? t`On turn` : t(ARMY_NAMES[army]);
  };

  // With 3 players the fourth army's arm stays on the board, so its corner says why nobody sits there.
  const corners = Object.fromEntries(
    FFA_ORDER.map((army) => [
      army,
      game.config.armies.includes(army) ? (
        <ArmyCorner
          key={army}
          army={army}
          out={outOf(army)}
          turn={game.board?.turn === army}
          cue={game.you === army ? cue : null}
          player={session.seats.find((s) => s.id === army)?.user?.name ?? t`Open seat`}
          you={game.you === army}
        />
      ) : (
        <EmptyCorner key={army} army={army} />
      ),
    ]),
  );

  const board = (
    <ChaosBoard
      geometry={play.geometry}
      cells={play.cells}
      bottom={bottom}
      moves={play.moves}
      onMove={playing ? play.onMove : undefined}
      premove={playing ? play.premove : undefined}
      lastMove={play.lastMove}
      checks={play.checks}
      corners={corners}
      overlay={<CenterEndBadge result={session.result} />}
      reserve={0}
      className="w-full"
    />
  );

  const outReason = myOut ? t(OUT_TEXT[myOut]) : '';
  const knockedOut = myOut && session.status === 'active' && (
    <Panel className="flex items-center gap-2 px-3 py-2">
      <SkullIcon className="size-5 shrink-0 text-destructive" aria-hidden />
      <span className="text-sm font-bold">
        <Trans>You're out ({outReason}). Watch who takes the last king.</Trans>
      </span>
    </Panel>
  );

  // Newest first, each with its ply number as a stable key.
  const recent = game.moves
    .map((move, ply) => ({ ...move, ply }))
    .slice(-12)
    .reverse();
  const moveList = (
    <Panel className="flex min-h-0 flex-1 flex-col gap-1.5 p-2.5">
      <span className="arcade-label px-1.5 pt-1 text-sm text-accent">
        <Trans>Moves</Trans>
      </span>
      <ol className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1.5">
        {recent.map((move) => (
          <li key={move.ply} className="flex items-center gap-2 text-sm font-bold">
            <span className="size-3 shrink-0 rounded-full border-2 border-ink" style={{ background: colorOf(move.army) }} aria-hidden />
            <span className="w-14 shrink-0 truncate text-muted-foreground">{t(ARMY_NAMES[move.army])}</span>
            <span className="truncate">{move.san}</span>
            {move.auto && (
              <span className="text-xs text-warning">
                <Trans>timer</Trans>
              </span>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );

  const resign = playing && (
    <ConfirmButton
      variant="secondary"
      className={cn(RESIGN_BUTTON, 'h-12 flex-row')}
      title={t`Resign?`}
      description={t`Your army turns to grey stones and you're out. The others play on.`}
      illustration="raisedHand"
      confirmLabel={t`Resign`}
      onConfirm={() => void send({ type: 'resign' })}
    >
      <FlagIcon /> <Trans>Resign</Trans>
    </ConfirmButton>
  );

  const chips = <MutatorChips mutators={game.config} rolled={game.rolled} />;

  // Clocks by the board: each army's corner names its player, so the seat cards stay off.
  const byBoard = clocks === 'board';
  if (wide) {
    return frame({
      board,
      left: (
        <>
          {chips}
          {!byBoard && order.map((army) => <Seat key={army} seatId={army} size="md" bar subtitle={subtitle(army)} />)}
        </>
      ),
      side: (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {knockedOut}
          <MoveTimer game={game} />
          {moveList}
        </div>
      ),
      controls: resign,
    });
  }
  const last = game.moves.at(-1);
  const lastArmy = last ? t(ARMY_NAMES[last.army]) : '';
  // The caption is an uppercase label; notation keeps its case (Rg1, not RG1).
  const lastSan = <span className="normal-case">{last?.san}</span>;
  return frame({
    board,
    top: (
      <div className="flex flex-col gap-2">
        {chips}
        {!byBoard && (
          <div className={cn('grid gap-2', order.length === 4 ? 'grid-cols-4' : 'grid-cols-3')}>
            {order.map((army) => (
              <Seat key={army} seatId={army} size="tile" />
            ))}
          </div>
        )}
      </div>
    ),
    bottom: (
      <div className="flex flex-col gap-2">
        {knockedOut}
        <MoveTimer game={game} />
        {last && (
          <span className="arcade-label truncate text-xs text-muted-foreground">
            {last.auto ? (
              <Trans>
                Last: <span style={{ color: colorOf(last.army) }}>{lastArmy}</span> {lastSan} (timer)
              </Trans>
            ) : (
              <Trans>
                Last: <span style={{ color: colorOf(last.army) }}>{lastArmy}</span> {lastSan}
              </Trans>
            )}
          </span>
        )}
      </div>
    ),
    controls: resign,
  });
}

/** PiP: the cross board beside the players in turn order. */
export function ChaosFfaCompact({ session, game, send, Seat }: CompactViewProps<'chaosffa'>) {
  const order = seatOrder(game);
  // The bar in each army's color doubles as the legend for the tiny board.
  const seats = order.map((army) => <Seat key={army} seatId={army} size="sm" bar />);
  if (game.phase === 'draft') {
    return (
      <DraftCompact deadlineAt={game.draft?.deadlineAt ?? null} label={mutatorsLabel(game.config)}>
        {seats}
      </DraftCompact>
    );
  }
  return (
    <div className="flex h-full items-center gap-2 p-1">
      <div className="w-[calc(100dvh-12px)] shrink-0">
        <ChaosCompactBoard
          id={session.id}
          game={game}
          send={send}
          bottom={bottomOf(game)}
          overlay={<CenterEndBadge result={session.result} />}
          className="rounded-xl p-0.5 [--board-reserve:12px]"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 self-stretch">
        {seats}
        <CompactResult />
      </div>
    </div>
  );
}
