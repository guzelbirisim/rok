import { Trans, useLingui } from '@lingui/react/macro';
import type { StandardView } from '@rok/shared';
import { Undo2Icon, XIcon } from 'lucide-react';
import { Button } from '@/ui/button';
import { Tip } from '@/ui/tooltip';
import { ACTION_BUTTON, PAUSED_LABEL } from '../shared/GameActions';
import type { GameViewProps } from '../types';

type Send = GameViewProps<'standard'>['send'];

/** Ask to take back your last move, or cancel the request while it waits. Rests while the game is `paused`. */
export function UndoButton({ game, send, paused }: { game: StandardView; send: Send; paused: boolean }) {
  const { t } = useLingui();
  if (game.undoOffer !== null && game.undoOffer === game.you) {
    return (
      <Tip label={paused ? t(PAUSED_LABEL) : t`Cancel your request`}>
        <Button
          variant="secondary"
          className={ACTION_BUTTON}
          disabled={paused}
          onClick={() => void send({ type: 'undo', action: 'cancel' })}
        >
          <XIcon /> <Trans>Asked</Trans>
        </Button>
      </Tip>
    );
  }
  return (
    <Tip label={paused ? t(PAUSED_LABEL) : t`Ask to take back your last move`}>
      <Button
        variant="secondary"
        className={ACTION_BUTTON}
        disabled={paused || !game.canUndo}
        onClick={() => void send({ type: 'undo', action: 'offer' })}
      >
        <Undo2Icon /> <Trans>Undo</Trans>
      </Button>
    </Tip>
  );
}
