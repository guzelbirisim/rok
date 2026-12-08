import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  type ArmyId,
  autoPlace,
  type BoardCell,
  DRAFT_BUDGET,
  depthOf,
  geometryOf,
  laneOf,
  PIECES,
  type PieceKind,
  type Placed,
  type Purchase,
  shapeOf,
  squareAt,
} from '@rok/rules/chaos';
import type { ChaosDuelView, ChaosFfaView } from '@rok/shared';
import { CheckIcon, MinusIcon, SparklesIcon, WandSparklesIcon } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { ChaosBoard } from '@/boards/ChaosBoard';
import { ChaosPieceArt } from '@/boards/ChaosBoardPieces';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { SWITCH_COPY } from './copy';
import { arrange, buy, canBuy, type Draft, fillUp, pointsLeft, sell, swap } from './draftLogic';
import { ARMY_NAMES, PIECE_NAMES } from './labels';
import { useCountdown, useCountdownTicks } from './useCountdown';

type DraftCommand = { type: 'buy'; purchase: Purchase } | { type: 'place'; placement: Placed[] | null } | { type: 'ready'; ready: boolean };

export interface DraftSlots {
  board: ReactNode;
  /** Timer, points and who is ready: above the board. */
  status: ReactNode;
  /** The shop: under the board on phones, beside it on wide screens. */
  pool: ReactNode;
  /** Auto place, fill up and ready. */
  actions: ReactNode;
}

/** Squares of an army's first two ranks. */
const zoneOf = (army: ArmyId): number[] =>
  [0, 1].flatMap((depth) => Array.from({ length: 8 }, (_, lane) => squareAt(army, lane, depth))).filter((sq) => sq >= 0);

/**
 * The Draft before move 1: buy an army with 39 points, arrange it on your first two rows, then Ready.
 * Every change goes to the server right away, so the timer running out keeps what you picked.
 * Other players' armies stay covered until the game starts; spectators see every army.
 */
export function useDraftScreen(
  game: ChaosDuelView | ChaosFfaView,
  send: (command: DraftCommand) => Promise<boolean>,
  bottom: ArmyId,
): DraftSlots {
  const { t } = useLingui();
  const draft = game.draft!;
  const you = game.you;
  const mine = you ? draft.armies.find((a) => a.army === you) : undefined;
  const guests = game.config.guests;
  const shuffled = draft.placement === 'shuffled';
  const seconds = useCountdown(draft.deadlineAt);
  useCountdownTicks(seconds, !!mine && !mine.ready);
  const geometry = geometryOf(shapeOf(game.config));

  const [local, setLocal] = useState<Draft>(() => {
    const purchase = mine?.purchase ?? {};
    return mine?.placement ? { purchase, placement: mine.placement } : arrange({ purchase, placement: [] });
  });

  function change(next: Draft) {
    if (next === local) return;
    const bought = next.purchase !== local.purchase;
    setLocal(next);
    if (bought) void send({ type: 'buy', purchase: next.purchase });
    if (!shuffled) void send({ type: 'place', placement: next.placement });
  }

  const cells = useMemo(() => {
    const out: BoardCell[] = geometry.playable.map(() => null);
    const put = (army: ArmyId, placement: readonly Placed[]) => {
      for (const p of placement) out[squareAt(army, p.lane, p.depth)] = { army, kind: p.kind };
    };
    for (const army of draft.armies) {
      if (army.army === you) put(army.army, local.placement);
      else if (!army.hidden && army.purchase) put(army.army, army.placement ?? autoPlace(army.purchase));
    }
    return out;
  }, [geometry, draft.armies, you, local.placement]);

  const secret = useMemo(() => draft.armies.filter((a) => a.hidden).flatMap((a) => zoneOf(a.army)), [draft.armies]);
  const zone = useMemo(() => (you && !shuffled ? zoneOf(you) : []), [you, shuffled]);

  const board = (
    <ChaosBoard
      geometry={geometry}
      cells={cells}
      bottom={bottom}
      secret={secret}
      arrange={
        you && !shuffled
          ? {
              squares: zone,
              onSwap: (from, to) =>
                change({
                  purchase: local.purchase,
                  placement: swap(
                    local.placement,
                    { lane: laneOf(you, from), depth: depthOf(you, from) },
                    { lane: laneOf(you, to), depth: depthOf(you, to) },
                  ),
                }),
            }
          : undefined
      }
      reserve={0}
      className="w-full"
    />
  );

  const left = pointsLeft(local.purchase);
  const secondsLeft = seconds ?? 0;
  const status = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
      <Chip tint={seconds !== null && seconds <= 10 ? 'danger' : 'star'} role="timer" aria-label={t`${secondsLeft} seconds left`}>
        {secondsLeft}s
      </Chip>
      {you ? (
        <span className="flex min-w-32 flex-1 items-center gap-2">
          <Meter value={left} max={DRAFT_BUDGET} tint="mint" label={t`Points left`} size="sm" className="flex-1" />
          <span className="arcade-label shrink-0 text-sm tabular-nums">
            {left}
            <span className="text-muted-foreground">/{DRAFT_BUDGET}</span>
          </span>
          <InfoHint title={SWITCH_COPY.draft.name} label={t`How the draft works`}>
            {t(SWITCH_COPY.draft.text)} <Trans>Points you don't spend are spent for you when you tap Ready or the time runs out.</Trans>
            {shuffled && <> {t`Chess960 shuffles your back row, so you only buy.`}</>}
          </InfoHint>
        </span>
      ) : (
        <span className="arcade-label text-sm text-muted-foreground">
          <Trans>Armies are being drafted</Trans>
        </span>
      )}
      <span className="flex flex-wrap gap-1.5">
        {draft.armies
          .filter((a) => a.army !== you)
          .map((a) => {
            const army = t(ARMY_NAMES[a.army]);
            return (
              <Chip key={a.army} tint={a.ready ? 'primary' : undefined}>
                {a.ready && <CheckIcon aria-hidden />}
                {a.ready ? t`${army} ready` : t`${army} choosing`}
              </Chip>
            );
          })}
      </span>
    </div>
  );

  const pool = you && (
    <ul aria-label={t`Pieces for sale`} className="grid grid-cols-5 gap-x-2 gap-y-3">
      {draft.pool.map((kind) => (
        <PoolItem
          key={kind}
          kind={kind}
          owner={you}
          count={local.purchase[kind] ?? 0}
          canBuy={canBuy(local.purchase, kind, guests)}
          onBuy={() => change(buy(local, kind, guests))}
          onSell={() => change(sell(local, kind))}
        />
      ))}
    </ul>
  );

  const actions = you && (
    <div className="flex w-full flex-wrap items-stretch gap-x-2 gap-y-3">
      {!shuffled && (
        <Button variant="secondary" className="h-12 min-w-25 flex-1 px-2 text-xs" onClick={() => change(arrange(local))}>
          <WandSparklesIcon /> <Trans>Auto place</Trans>
        </Button>
      )}
      <Button
        variant="secondary"
        className="h-12 min-w-25 flex-1 px-2 text-xs"
        disabled={left === 0}
        onClick={() => change(fillUp(local, guests))}
      >
        <SparklesIcon /> <Trans>Fill up</Trans>
      </Button>
      <Button
        variant={mine?.ready ? 'secondary' : 'primary'}
        className="h-12 min-w-25 flex-[1.4] px-2"
        onClick={() => {
          // Ready spends what's left (the server does too), so the board shows the army that will play.
          if (!mine?.ready) change(fillUp(local, guests));
          void send({ type: 'ready', ready: !mine?.ready });
        }}
      >
        <CheckIcon /> {mine?.ready ? t`Not yet` : t`Ready`}
      </Button>
    </div>
  );

  return { board, status, pool, actions };
}

function PoolItem({
  kind,
  owner,
  count,
  canBuy,
  onBuy,
  onSell,
}: {
  kind: PieceKind;
  owner: ArmyId;
  count: number;
  canBuy: boolean;
  onBuy: () => void;
  onSell: () => void;
}) {
  const { t } = useLingui();
  const name = t(PIECE_NAMES[kind]);
  const points = PIECES[kind].value;
  return (
    <li className="relative">
      <button
        type="button"
        disabled={!canBuy}
        aria-label={
          count > 0
            ? t`Buy one ${name} for ${points} points, you have ${count}`
            : t`Buy one ${name} for ${plural(points, { one: '# point', other: '# points' })}`
        }
        onClick={onBuy}
        className={cn(
          'flex w-full flex-col items-center rounded-[12px] border-2 border-ink bg-card px-0.5 pt-0.5 pb-1 shadow-[0_3px_0_var(--ink)] outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/60 enabled:hover:-translate-y-0.5 enabled:active:translate-y-0.5 disabled:opacity-45',
          count > 0 && 'bg-surface-2',
        )}
      >
        <span className="block size-8 [@media(min-height:700px)]:size-12">
          <ChaosPieceArt kind={kind} owner={owner} px={32} />
        </span>
        <span className="text-[11px] leading-none font-extrabold tabular-nums">{points}</span>
      </button>
      {count > 0 && (
        <>
          <span className="pointer-events-none absolute -top-2 -right-1.5 grid size-5 place-items-center rounded-full border-2 border-ink bg-primary text-[10px] font-extrabold text-ink">
            {count}
          </span>
          <button
            type="button"
            aria-label={t`Sell one ${name}`}
            onClick={onSell}
            className="absolute -bottom-1.5 -left-1.5 grid size-5 place-items-center rounded-full border-2 border-ink bg-destructive text-white outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
          >
            <MinusIcon className="size-3" strokeWidth={3} />
          </button>
        </>
      )}
    </li>
  );
}

/** Wide screens: the shop with each piece's name. */
export function DraftPoolPanel({ pool, actions }: Pick<DraftSlots, 'pool' | 'actions'>) {
  if (!pool) return null;
  return (
    <Panel className="flex flex-col gap-3 p-3.5">
      <span className="arcade-label text-sm text-accent">
        <Trans>Buy your army</Trans>
      </span>
      {pool}
      <span className="text-xs font-semibold text-muted-foreground">
        <Trans>Tap a piece to buy it, the red minus to sell. Drag pieces on your rows to move them.</Trans>
      </span>
      {actions}
    </Panel>
  );
}
