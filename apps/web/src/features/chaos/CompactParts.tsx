import { Trans } from '@lingui/react/macro';
import { type ArmyId, decodeBoard, geometryOf, shapeOf } from '@rok/rules/chaos';
import type { ChaosDuelView, ChaosFfaView } from '@rok/shared';
import { type ReactNode, useMemo } from 'react';
import { ChaosBoard } from '@/boards/ChaosBoard';
import { Chip } from '@/ui/kit/Chip';
import { useCountdown } from './useCountdown';

/** The board to look at, nothing to play: picture-in-picture. */
export function ChaosViewBoard({
  game,
  bottom,
  overlay,
  className,
}: {
  game: ChaosDuelView | ChaosFfaView;
  bottom: ArmyId;
  overlay?: ReactNode;
  className?: string;
}) {
  const geometry = geometryOf(shapeOf(game.config));
  const cells = useMemo(() => (game.board ? decodeBoard(geometry, game.board.board) : []), [game.board, geometry]);
  return (
    <ChaosBoard
      geometry={geometry}
      cells={cells}
      bottom={bottom}
      lastMove={game.board?.lastMove}
      checks={game.board?.checks}
      hill={game.config.variant === 'koth' ? geometry.hill : undefined}
      overlay={overlay}
      reserve={0}
      className={className}
    />
  );
}

/** PiP during the draft: the seconds left, the rules and the seats. */
export function DraftCompact({ deadlineAt, label, children }: { deadlineAt: number | null; label: string; children: ReactNode }) {
  const seconds = useCountdown(deadlineAt) ?? 0;
  return (
    <div className="flex h-dvh flex-col justify-center gap-2 p-2">
      <span className="flex min-w-0 items-center gap-2">
        <Chip tint="star">
          <Trans>Draft {seconds}s</Trans>
        </Chip>
        <span className="arcade-label truncate text-xs text-muted-foreground">{label}</span>
      </span>
      {children}
    </div>
  );
}
