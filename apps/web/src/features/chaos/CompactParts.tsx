import { Trans } from '@lingui/react/macro';
import type { ArmyId } from '@rok/rules/chaos';
import type { ChaosDuelView, ChaosFfaView } from '@rok/shared';
import type { ReactNode } from 'react';
import { ChaosBoard } from '@/boards/ChaosBoard';
import { Chip } from '@/ui/kit/Chip';
import { type MoveCommand, useChaosPlay } from './useChaosPlay';
import { useCountdown } from './useCountdown';

/**
 * The board in picture-in-picture: nothing to play by hand, but it runs the same play as the full view
 * (session `id`), so a premove queued there shows here and still plays when our turn comes.
 */
export function ChaosCompactBoard({
  id,
  game,
  send,
  bottom,
  overlay,
  className,
}: {
  id: string;
  game: ChaosDuelView | ChaosFfaView;
  send: (command: MoveCommand) => Promise<boolean>;
  bottom: ArmyId;
  overlay?: ReactNode;
  className?: string;
}) {
  const play = useChaosPlay(id, game, send);
  return (
    <ChaosBoard
      geometry={play.geometry}
      cells={play.cells}
      bottom={bottom}
      premove={play.premove}
      lastMove={play.lastMove}
      checks={play.checks}
      hill={play.hill}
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
