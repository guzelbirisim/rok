import { Trans, useLingui } from '@lingui/react/macro';
import type { StandardView } from '@rok/shared';
import { Undo2Icon, XIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { Button } from '@/ui/button';
import { Tip } from '@/ui/tooltip';
import { ACTION_BUTTON, OfferBar, PAUSED_LABEL } from '../shared/GameActions';
import type { GameViewProps } from '../types';

type Send = GameViewProps<'standard'>['send'];

/** The opponent is asking to take back moves: say yes or no. */
export function UndoOfferBar({ game, send, name }: { game: StandardView; send: Send; name: string }) {
  const offerId = game.undoOfferId ?? undefined;
  return (
    <OfferBar
      icon={<Undo2Icon className="text-accent" aria-hidden />}
      actions={
        <>
          <Button size="sm" onClick={() => void send({ type: 'undo', action: 'accept', offerId })}>
            <Trans>Yes</Trans>
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void send({ type: 'undo', action: 'decline', offerId })}>
            <Trans>No</Trans>
          </Button>
        </>
      }
    >
      <Trans>{name} wants to undo</Trans>
    </OfferBar>
  );
}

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

/** A toast and a sound when the opponent asks for a takeback, once per request. */
export function useUndoNotice(game: StandardView, name: string): void {
  const { t } = useLingui();
  const theirs = game.undoOffer !== null && game.undoOffer !== game.you ? game.undoOfferId : null;
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (theirs === null || theirs === seen.current) return;
    seen.current = theirs;
    playSound('notify');
    toast(t`${name} wants to undo their last move`);
  }, [theirs, name, t]);
}
