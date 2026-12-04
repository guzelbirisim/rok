import { AI_LEVELS, aiLevel } from '@rok/rules';
import type { VoteConfig } from '@rok/shared';
import { BotIcon, UsersIcon } from 'lucide-react';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from '../shared/SetupRow';
import type { SetupFormProps } from '../types';

const VOTE_SECONDS = [15, 30, 60, 120] as const;

/** Who you play against, the computer's level, and how long each vote lasts. */
export function VoteSetup({ value, onChange }: SetupFormProps<'vote'>) {
  return (
    <div className="flex flex-col gap-3">
      <SetupRow label="Opponent">
        <ToggleGroup
          type="single"
          value={value.opponent}
          // Radix sends '' when the active item is clicked again.
          onValueChange={(opponent) => opponent && onChange({ ...value, opponent: opponent as VoteConfig['opponent'] })}
          className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex"
          aria-label="Opponent"
        >
          <ToggleGroupItem value="team" title="Two teams vote against each other" className={cn(SETUP_CHOICE, 'gap-1.5 px-2.5')}>
            <UsersIcon /> Team vs team
          </ToggleGroupItem>
          <ToggleGroupItem value="computer" title="Everyone votes together" className={cn(SETUP_CHOICE, 'gap-1.5 px-2.5')}>
            <BotIcon /> All vs computer
          </ToggleGroupItem>
        </ToggleGroup>
      </SetupRow>

      {value.opponent === 'computer' && (
        <SetupRow
          label="Computer"
          hint={
            <InfoHint title="Computer strength">
              Level 1 is gentle, level 8 plays like a master. This one: {aiLevel(value.engineLevel).name}, about{' '}
              {aiLevel(value.engineLevel).strength.replace('about ', '')} rating.
            </InfoHint>
          }
        >
          <ToggleGroup
            type="single"
            value={String(value.engineLevel)}
            onValueChange={(level) => level && onChange({ ...value, engineLevel: Number(level) })}
            className="grid grid-cols-4 gap-x-2 gap-y-3 sm:grid-cols-8"
            aria-label="Computer level"
          >
            {AI_LEVELS.map((l) => (
              <ToggleGroupItem
                key={l.level}
                value={String(l.level)}
                aria-label={`Level ${l.level}: ${l.name}`}
                title={l.name}
                className={cn(SETUP_CHOICE, 'h-auto min-w-0 flex-col gap-0.5 px-1 py-1.5 text-[10px]')}
              >
                <RobotAvatar level={l.level} size="sm" />
                {l.level}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SetupRow>
      )}

      <SetupRow label="Each vote" hint={<InfoHint title="Time per vote">How long your team has to agree on each move.</InfoHint>}>
        <ToggleGroup
          type="single"
          value={String(value.voteSeconds)}
          onValueChange={(seconds) => seconds && onChange({ ...value, voteSeconds: Number(seconds) })}
          className="grid grid-cols-4 gap-x-2 gap-y-3 sm:flex"
          aria-label="Time per vote"
        >
          {VOTE_SECONDS.map((s) => (
            <ToggleGroupItem key={s} value={String(s)} className={cn(SETUP_CHOICE, 'font-display text-base normal-case tracking-normal')}>
              {s < 60 ? `${s}s` : `${s / 60}m`}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </SetupRow>
    </div>
  );
}
