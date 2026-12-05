import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { Side } from '@rok/rules';
import type { BughouseHint, DropRole } from '@rok/shared';
import { HeartIcon, HourglassIcon, ZapIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PieceArt } from '@/boards/Pocket';
import { Tip } from '@/ui/tooltip';

const NEEDS: Record<Extract<BughouseHint, `need-${string}`>, DropRole> = {
  'need-p': 'p',
  'need-n': 'n',
  'need-b': 'b',
  'need-r': 'r',
  'need-q': 'q',
};

const OTHERS: Record<Exclude<BughouseHint, keyof typeof NEEDS>, ReactNode> = {
  wait: <HourglassIcon />,
  hurry: <ZapIcon />,
  thanks: <HeartIcon />,
};

/** What each chip says, whole sentences so every language can word them its own way. */
const TEXTS: Record<BughouseHint, MessageDescriptor> = {
  'need-p': msg`I need a pawn`,
  'need-n': msg`I need a knight`,
  'need-b': msg`I need a bishop`,
  'need-r': msg`I need a rook`,
  'need-q': msg`I need a queen`,
  wait: msg`Hold on`,
  hurry: msg`Go fast`,
  thanks: msg`Thanks!`,
};

const isNeed = (hint: BughouseHint): hint is keyof typeof NEEDS => hint in NEEDS;

/** The chip's words, for a toast or a bubble; render with `t(...)` / `i18n._(...)`. */
export function hintText(hint: BughouseHint): MessageDescriptor {
  return TEXTS[hint];
}

/** The chip's art: the wanted piece in the sender's color, or an icon. */
export function HintArt({ hint, color }: { hint: BughouseHint; color: Side }) {
  if (isNeed(hint)) return <PieceArt role={NEEDS[hint]} color={color} px={24} className="size-6" />;
  return <span className="[&_svg]:size-4">{OTHERS[hint]}</span>;
}

const ORDER = [...Object.keys(NEEDS), ...Object.keys(OTHERS)] as BughouseHint[];

/** Quick-chat chips for the partner: "I need a knight", "Hold on", and so on. One row of eight fits a 360px phone. */
export function HintChips({ color, disabled, onSend }: { color: Side; disabled: boolean; onSend: (hint: BughouseHint) => void }) {
  const { t } = useLingui();
  return (
    <div role="toolbar" aria-label={t`Tell your partner`} className="flex flex-wrap items-center gap-1">
      {ORDER.map((hint) => (
        <Tip key={hint} label={t(TEXTS[hint])}>
          <button
            type="button"
            disabled={disabled}
            aria-label={t(TEXTS[hint])}
            onClick={() => onSend(hint)}
            className="press-3d grid size-7 shrink-0 place-items-center rounded-[10px] bg-secondary text-candy-pink outline-none [--press-depth:2px] [--press-edge:var(--secondary-edge)] focus-visible:ring-4 focus-visible:ring-ring/60 disabled:opacity-50 [&_svg]:size-3.5"
          >
            <HintArt hint={hint} color={color} />
          </button>
        </Tip>
      ))}
    </div>
  );
}
