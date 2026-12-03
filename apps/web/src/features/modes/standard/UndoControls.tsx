import type { StandardView } from '@chessdc/shared';
import { Undo2Icon, XIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { Button } from '@/ui/button';
import { Tip } from '@/ui/tooltip';
import type { GameViewProps } from '../types';

type Send = GameViewProps<'standard'>['send'];

/** The opponent is asking to take back moves: say yes or no. */
export function UndoOfferBar({ game, send, name }: { game: StandardView; send: Send; name: string }) {
  const offerId = game.undoOfferId ?? undefined;
  return (
    <motion.div
      initial={{ scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className="flex min-w-0 items-center gap-2 rounded-2xl bg-surface-2 py-1 pr-1 pl-3"
    >
      <Undo2Icon className="size-5 shrink-0 text-candy-sky" aria-hidden />
      <span className="min-w-0 truncate font-display font-semibold">
        {name} wants to undo<span className="max-[480px]:hidden"> their last move</span>
      </span>
      <Button size="sm" onClick={() => void send({ type: 'undo', action: 'accept', offerId })}>
        Yes
      </Button>
      <Button size="sm" variant="secondary" onClick={() => void send({ type: 'undo', action: 'decline', offerId })}>
        No
      </Button>
    </motion.div>
  );
}

/** Ask to take back your last move, or cancel the request while it waits. */
export function UndoButton({ game, send }: { game: StandardView; send: Send }) {
  if (game.undoOffer !== null && game.undoOffer === game.you) {
    return (
      <Tip label="Cancel your request">
        <Button size="sm" variant="secondary" onClick={() => void send({ type: 'undo', action: 'cancel' })}>
          <XIcon /> Undo asked…
        </Button>
      </Tip>
    );
  }
  return (
    <Tip label="Ask to take back your last move">
      <Button size="sm" variant="secondary" disabled={!game.canUndo} onClick={() => void send({ type: 'undo', action: 'offer' })}>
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
