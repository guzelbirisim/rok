import { Trans, useLingui } from '@lingui/react/macro';
import { CHANGELOG } from '@rok/shared';
import { XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CommunityInvite } from '@/features/community/CommunityInvite';
import { localStore } from '@/lib/storage';
import { Button } from '@/ui/button';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { entryToShow } from './changelog';

const SEEN_KEY = 'rok.whatsNewSeen';
/** On screen this long, the note counts as seen; a screen that flashes by while a route loads doesn't use it up. */
const SEEN_AFTER_MS = 1500;
/** Read when this chunk loads, before this visit saves any setting: a device with settings has used Rok before. */
const returning = localStore.get('chessdc.settings') !== null;

/**
 * "What's new", once after an update: a small note in the corner of the next screen that isn't a game (the shell
 * mounts it only there). It counts as seen once it has been on screen a moment; the X just puts it away.
 */
export default function WhatsNewNote() {
  const { i18n, t } = useLingui();
  const [entry] = useState(() => entryToShow(CHANGELOG, localStore.get(SEEN_KEY), returning));
  const [open, setOpen] = useState(entry !== null);
  useEffect(() => {
    const newest = CHANGELOG[0];
    if (!newest) return;
    const timer = setTimeout(() => localStore.set(SEEN_KEY, newest.id), entry ? SEEN_AFTER_MS : 0);
    return () => clearTimeout(timer);
  }, [entry]);
  if (!entry || !open) return null;
  return (
    <Panel
      role="note"
      aria-labelledby="whats-new-title"
      glow="sky"
      className="fade-in-0 slide-in-from-bottom-2 fixed inset-x-3 bottom-[calc(var(--shell-bottom)+0.75rem)] z-30 flex animate-in flex-col gap-2 p-3 pr-2 sm:inset-x-auto sm:right-5 sm:w-88"
    >
      <div className="flex items-center gap-2">
        <Illustration name="partyPopper" className="size-8" />
        <h2 id="whats-new-title" className="arcade-label min-w-0 flex-1 text-sm text-accent">
          <Trans>What's new</Trans>
        </h2>
        <Button variant="ghost" size="icon-sm" aria-label={t`Close`} onClick={() => setOpen(false)} className="shrink-0">
          <XIcon />
        </Button>
      </div>
      <ul className="flex flex-col gap-1.5 pr-1 pl-5 text-sm leading-snug font-semibold">
        {entry.notes.map((note) => (
          <li key={note} className="list-disc">
            {i18n._(note)}
          </li>
        ))}
      </ul>
      <CommunityInvite place="whats_new" form="row" />
    </Panel>
  );
}
