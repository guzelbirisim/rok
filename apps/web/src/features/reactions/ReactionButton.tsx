import { Trans, useLingui } from '@lingui/react/macro';
import { REACTION_EMOTES } from '@rok/shared';
import { SmileIcon, SmilePlusIcon } from 'lucide-react';
import { useId } from 'react';
import { illustrations } from '@/assets/illustrations';
import { track } from '@/lib/telemetry';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover';
import { Switch } from '@/ui/switch';
import { Tip } from '@/ui/tooltip';
import { EMOTES } from './emotes';
import { useReactions } from './ReactionsProvider';

/**
 * The game header's reaction button: a row of emotes that stays open for quick taps, and the switch
 * that turns reactions on or off right there.
 */
export function ReactionButton() {
  const { t } = useLingui();
  const reactions = useReactions();
  const set = useSettings((s) => s.set);
  const id = useId();
  if (!reactions) return null;
  const { on, send, cooling } = reactions;
  return (
    <Popover>
      <Tip label={t`Reactions`}>
        <PopoverTrigger asChild>
          <Button variant="quiet" size="icon-sm" aria-label={t`Reactions`}>
            {on ? <SmilePlusIcon /> : <SmileIcon className="opacity-50" />}
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent className="flex w-auto flex-col gap-2 p-2.5">
        {on ? (
          <fieldset aria-label={t`Send a reaction`} className="grid min-w-0 grid-cols-8 gap-0.5">
            {REACTION_EMOTES.map((emote) => {
              const label = t(EMOTES[emote].label);
              return (
                <button
                  key={emote}
                  type="button"
                  aria-label={label}
                  title={label}
                  disabled={cooling}
                  onClick={() => send(emote)}
                  className="grid size-9 place-items-center rounded-xl outline-none transition hover:bg-muted focus-visible:ring-4 focus-visible:ring-ring/60 active:scale-90 disabled:opacity-40 motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <img src={illustrations[EMOTES[emote].art]} alt="" draggable={false} className="size-7 select-none object-contain" />
                </button>
              );
            })}
          </fieldset>
        ) : (
          <p className="max-w-56 text-xs font-semibold text-muted-foreground">
            <Trans>Reactions are off. Turn them on to see and send them.</Trans>
          </p>
        )}
        <div className="flex items-center justify-between gap-3 border-ink border-t-2 pt-2">
          <label htmlFor={id} className="cursor-pointer text-xs font-extrabold">
            <Trans>Show reactions</Trans>
          </label>
          <Switch
            id={id}
            checked={on}
            onCheckedChange={(value) => {
              set({ reactions: value });
              track('setting', { key: 'reactions', value });
            }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
