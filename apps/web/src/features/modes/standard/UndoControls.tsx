import type { StandardView } from '@rok/shared';
import { Undo2Icon, XIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { Button } from '@/ui/button';
import { Tip } from '@/ui/tooltip';
import { ACTION_BUTTON, OfferBar } from '../shared/GameActions';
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
            Yes
          </Button>
          <Button size="sm" variant="secondary" onClick={() => void send({ type: 'undo', action: 'decline', offerId })}>
            No
          </Button>
        </>
      }
    >
      {name} wants to undo
    </OfferBar>
  );
}

/** Ask to take back your last move, or cancel the request while it waits. */
export function UndoButton({ game, send }: { game: StandardView; send: Send }) {
  if (game.undoOffer !== null && game.undoOffer === game.you) {
    return (
      <Tip label="Cancel your request">
        <Button variant="secondary" className={ACTION_BUTTON} onClick={() => void send({ type: 'undo', action: 'cancel' })}>
          <XIcon /> Asked
        </Button>
      </Tip>
    );
  }
  return (
    <Tip label="Ask to take back your last move">
      <Button
        variant="secondary"
        className={ACTION_BUTTON}
        disabled={!game.canUndo}
        onClick={() => void send({ type: 'undo', action: 'offer' })}
      >
        <Undo2Icon /> Undo
      </Button>
    </Tip>
  );
}

/** A toast and a sound when the opponent asks for a takeback, once per request. */
export function useUndoNotice(game: StandardView, name: string): void {
  const theirs = game.undoOffer !== null && game.undoOffer !== game.you ? game.undoOfferId : null;
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (theirs === null || theirs === seen.current) return;
    seen.current = theirs;
    playSound('notify');
    toast(`${name} wants to undo their last move`);
  }, [theirs, name]);
}
