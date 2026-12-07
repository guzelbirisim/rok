import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ArmyId, OutReason } from '@rok/rules/chaos';
import type { ChaosFfaView } from '@rok/shared';
import { FlagIcon, SkullIcon, TimerIcon } from 'lucide-react';
import type { CSSProperties } from 'react';
import { ChaosBoard } from '@/boards/ChaosBoard';
import { ARMY_COLORS } from '@/boards/fourPlayerGeometry';
import { cn } from '@/lib/utils';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { ChaosCompactBoard, DraftCompact } from '../../chaos/CompactParts';
import { DraftPoolPanel, useDraftScreen } from '../../chaos/DraftScreen';
import { ARMY_NAMES, mutatorsLabel } from '../../chaos/labels';
import { MutatorChips } from '../../chaos/MutatorChips';
import { draftSeatLine } from '../../chaos/seats';
import { useChaosPlay } from '../../chaos/useChaosPlay';
import { useCountdown } from '../../chaos/useCountdown';
import { CenterEndBadge } from '../../session/FinalMarks';
import { CompactResult } from '../../session/ResultPanel';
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

/** A small badge in each army's cut corner: its color, who plays it ("You" for yours), and why it's out. */
function ArmyCorner({
  army,
  out,
  turn,
  player,
  you,
}: {
  army: ArmyId;
  out: OutReason | null;
  turn: boolean;
  player?: string;
  you: boolean;
}) {
  const { t } = useLingui();
  if (player !== undefined) {
    return (
      <div
        style={{ '--army': colorOf(army) } as CSSProperties}
        className={cn(
          '@container grid size-full place-items-center rounded-xl border-3 border-ink bg-[color-mix(in_oklab,var(--army)_30%,var(--card))] py-[6%] text-center transition-shadow',
          turn && 'border-(--army) shadow-[0_0_0_3px_var(--army),0_0_22px_-2px_var(--army)]',
          out && 'bg-surface-3 opacity-80',
        )}
      >
        <PlayerLabel army={t(ARMY_NAMES[army])} player={player} you={you} out={!!out} points={null} />
        {out && (
          <span className="arcade-label flex items-center gap-[4%] text-[max(8px,11cqw)] leading-tight">
            <SkullIcon className="size-[1.2em]" aria-hidden />
            {t(OUT_TEXT[out])}
          </span>
        )}
      </div>
    );
  }
  return (
    <div
      style={{ '--army': colorOf(army) } as CSSProperties}
      className={cn(
        'grid size-full place-items-center rounded-xl border-3 border-ink bg-[color-mix(in_oklab,var(--army)_30%,var(--card))] p-0.5 text-center',
        turn && 'bg-(--army) text-ink',
        out && 'bg-surface-3 opacity-80',
      )}
    >
      <span className="arcade-label text-[clamp(8px,1.6vmin,12px)] leading-tight">
        {out ? (
          <>
            <SkullIcon className="mx-auto mb-0.5 size-[1.4em]" aria-hidden />
            {t(OUT_TEXT[out])}
          </>
        ) : (
          t(ARMY_NAMES[army])
        )}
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
  const subtitle = (army: ArmyId) => {
    const out = outOf(army);
    if (out) {
      const why = t(OUT_TEXT[out]);
      return t`Out · ${why}`;
    }
    return game.board?.turn === army ? t`On turn` : t(ARMY_NAMES[army]);
  };

  const corners = Object.fromEntries(
    game.config.armies.map((army) => [
      army,
      <ArmyCorner
        key={army}
        army={army}
        out={outOf(army)}
        turn={game.board?.turn === army}
        player={session.seats.find((s) => s.id === army)?.user?.name ?? t`Open seat`}
        you={game.you === army}
      />,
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
