import { Trans, useLingui } from '@lingui/react/macro';
import { type ArmyId, decodeBoard, geometryOf, shapeOf } from '@rok/rules/chaos';
import { useCallback, useMemo, useState } from 'react';
import { ChaosBoard } from '@/boards/ChaosBoard';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { sideOf } from '@/features/games/gameView';
import { CompactReplay, endingLine, ReplayControls, ReplayPlayerRow, ReplayResultCard } from '@/features/replay/ReplayKit';
import { ShareActions } from '@/features/replay/ShareActions';
import { useReplayCursor } from '@/features/replay/useReplayCursor';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSession } from '@/stores/session';
import { Panel } from '@/ui/kit/Panel';
import { ChaosPocket } from '../../chaos/ChaosPocket';
import { ChaosRulesButton } from '../../chaos/ChaosRulesButton';
import { CHAOS_RESULT_REASONS } from '../../chaos/labels';
import type { ReplayViewProps } from '../types';
import { buildChaosReplay } from './replayFrames';

/** Wide enough for the result and moves beside the board. */
const WIDE = '(min-width: 1024px)';

/**
 * A stored Chaos Duel, replayed with the engine: the whole board (fog lifted), both pockets in
 * Crazyhouse and the three-check count, step by step.
 */
export function ChaosReplay({ game, replay }: ReplayViewProps<'chaos'>) {
  const { t } = useLingui();
  const me = useSession((s) => s.user);
  const built = useMemo(() => buildChaosReplay(game, replay), [game, replay]);
  const [bottom, setBottom] = useState<ArmyId>(() => (me && sideOf(game, me.id) === 'black' ? 'black' : 'white'));
  const flip = useCallback(() => setBottom((b) => (b === 'white' ? 'black' : 'white')), []);
  const cursor = useReplayCursor(built.sans.length, flip);
  const view = built.frames[cursor.index + 1] ?? built.frames[0]!;
  const config = view.config;
  const geometry = geometryOf(shapeOf(config));
  const cells = useMemo(() => decodeBoard(geometry, view.board), [geometry, view.board]);
  const compact = useIsCompact();
  const wide = useMediaQuery(WIDE);
  const top: ArmyId = bottom === 'white' ? 'black' : 'white';
  const armyOf = (army: ArmyId) => view.armies.find((a) => a.id === army);

  const board = (
    <ChaosBoard
      geometry={geometry}
      cells={cells}
      bottom={bottom}
      lastMove={view.lastMove}
      checks={view.checks}
      hill={config.variant === 'koth' ? geometry.hill : undefined}
      reserve={compact ? 16 : 0}
      className={compact ? undefined : 'w-full'}
    />
  );

  if (compact) return <CompactReplay board={board} game={game} controls={<ReplayControls cursor={cursor} onFlip={flip} small />} />;

  const pocket = (army: ArmyId, size: 'sm' | 'md') => {
    const held = armyOf(army)?.pocket;
    return config.variant === 'crazyhouse' && held ? <ChaosPocket pocket={held} owner={army} size={size} /> : null;
  };
  const checks = (army: ArmyId) => {
    if (config.variant !== 'threeCheck') return undefined;
    const count = armyOf(army)?.checks ?? 0;
    return t`${count} of 3 checks`;
  };
  const row = (army: ArmyId, slim = false) => (
    <ReplayPlayerRow
      player={game[army === 'white' ? 'white' : 'black']}
      color={army === 'white' ? 'white' : 'black'}
      result={game.result}
      subtitle={checks(army)}
      slim={slim}
      extra={slim && pocket(army, 'sm')}
    />
  );
  // Wide screens put the players and pockets beside the board, so short ones (Discord's focused view) keep a big board.
  // On phones Crazyhouse gets one slim line per side (name, pocket, score), so the board keeps the height.
  const narrowRow = (army: ArmyId) => row(army, config.variant === 'crazyhouse');
  const left = wide && (
    <div className="flex flex-1 flex-col justify-between gap-3">
      <div className="flex flex-col gap-2">
        {row(top)}
        {pocket(top, 'md')}
      </div>
      <div className="flex flex-col gap-2">
        {pocket(bottom, 'md')}
        {row(bottom)}
      </div>
    </div>
  );

  const reasonDescriptor = game.meta?.chaos ? CHAOS_RESULT_REASONS[game.meta.chaos.reason] : undefined;
  const reason = reasonDescriptor ? t(reasonDescriptor) : '';
  const info = (
    <>
      <ReplayResultCard game={game} illustration="dizzyFace" ending={reason ? <Trans>Won {reason}</Trans> : endingLine(game)}>
        <ChaosRulesButton mutators={config} className="h-auto min-h-9 max-w-full shrink py-1.5 whitespace-normal" />
      </ReplayResultCard>
      <Panel className={cn('p-1.5', wide && 'flex min-h-0 flex-1 flex-col')}>
        <MoveList sans={built.sans} current={cursor.index} onSelect={cursor.go} className={wide ? 'min-h-0' : 'max-h-56'} />
      </Panel>
      <ShareActions game={game} chess={false} />
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      <GameFrame
        board={board}
        top={!wide && narrowRow(top)}
        bottom={!wide && narrowRow(bottom)}
        left={left}
        controls={<ReplayControls cursor={cursor} onFlip={flip} />}
        side={wide && info}
      />
      {!wide && <aside className="flex min-w-0 flex-col gap-3">{info}</aside>}
    </div>
  );
}
