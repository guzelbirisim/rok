import type { Side } from '@rok/rules';
import type { BughouseHint, DropRole } from '@rok/shared';
import { HeartIcon, HourglassIcon, ZapIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PIECE_NAMES, PieceArt } from '@/boards/Pocket';
import { Tip } from '@/ui/tooltip';

const NEEDS: Record<Extract<BughouseHint, `need-${string}`>, DropRole> = {
  'need-p': 'p',
  'need-n': 'n',
  'need-b': 'b',
  'need-r': 'r',
  'need-q': 'q',
};

const OTHERS: Record<Exclude<BughouseHint, keyof typeof NEEDS>, { label: string; icon: ReactNode }> = {
  wait: { label: 'Hold on', icon: <HourglassIcon /> },
  hurry: { label: 'Go fast', icon: <ZapIcon /> },
  thanks: { label: 'Thanks!', icon: <HeartIcon /> },
};

const isNeed = (hint: BughouseHint): hint is keyof typeof NEEDS => hint in NEEDS;

export function hintText(hint: BughouseHint): string {
  return isNeed(hint) ? `I need a ${PIECE_NAMES[NEEDS[hint]]}` : OTHERS[hint].label;
}

/** The chip's art: the wanted piece in the sender's color, or an icon. */
export function HintArt({ hint, color }: { hint: BughouseHint; color: Side }) {
  if (isNeed(hint)) return <PieceArt role={NEEDS[hint]} color={color} px={24} className="size-6" />;
  return <span className="[&_svg]:size-4">{OTHERS[hint].icon}</span>;
}

const ORDER = [...Object.keys(NEEDS), ...Object.keys(OTHERS)] as BughouseHint[];

/** Quick-chat chips for the partner: "I need a knight", "Hold on", and so on. */
export function HintChips({ color, disabled, onSend }: { color: Side; disabled: boolean; onSend: (hint: BughouseHint) => void }) {
  return (
    <div role="toolbar" aria-label="Tell your partner" className="flex flex-wrap items-center gap-1">
      {ORDER.map((hint) => (
        <Tip key={hint} label={hintText(hint)}>
          <button
            type="button"
            disabled={disabled}
            aria-label={hintText(hint)}
            onClick={() => onSend(hint)}
            className="press-3d grid size-8 shrink-0 place-items-center rounded-xl bg-secondary text-candy-pink outline-none [--press-depth:2px] [--press-edge:var(--secondary-edge)] focus-visible:ring-4 focus-visible:ring-ring/60 disabled:opacity-50"
          >
            <HintArt hint={hint} color={color} />
          </button>
        </Tip>
      ))}
    </div>
  );
}
