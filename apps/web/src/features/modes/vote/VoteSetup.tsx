import { AI_LEVELS, aiLevel } from '@chessdc/rules';
import type { VoteConfig } from '@chessdc/shared';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { Illustration } from '@/ui/kit/Illustration';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import type { SetupFormProps } from '../types';

const VOTE_SECONDS = [15, 30, 60, 120] as const;

/** Who you play against, the computer's level, and how long each vote lasts. */
export function VoteSetup({ value, onChange }: SetupFormProps<'vote'>) {
  return (
    <div className="flex flex-col gap-4">
      <ToggleGroup
        type="single"
        value={value.opponent}
        // Radix sends '' when the active item is clicked again.
        onValueChange={(opponent) => opponent && onChange({ ...value, opponent: opponent as VoteConfig['opponent'] })}
        className="grid grid-cols-2"
        aria-label="Opponent"
      >
        <ToggleGroupItem value="team" className="h-auto flex-col gap-1 py-2">
          <Illustration name="people" className="size-10" />
          Team vs team
          <span className="font-sans text-xs font-semibold opacity-80">Two teams vote against each other</span>
        </ToggleGroupItem>
        <ToggleGroupItem value="computer" className="h-auto flex-col gap-1 py-2">
          <Illustration name="robot" className="size-10" />
          All vs computer
          <span className="font-sans text-xs font-semibold opacity-80">Everyone votes together</span>
        </ToggleGroupItem>
      </ToggleGroup>

      {value.opponent === 'computer' && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col">
            <span className="font-display font-semibold">Computer strength</span>
            <span className="text-sm font-semibold text-muted-foreground">
              Level 1 is gentle, level 8 plays like a master. This one: {aiLevel(value.engineLevel).strength} rating.
            </span>
          </div>
          <ToggleGroup
            type="single"
            value={String(value.engineLevel)}
            onValueChange={(level) => level && onChange({ ...value, engineLevel: Number(level) })}
            className="grid grid-cols-4"
            aria-label="Computer level"
          >
            {AI_LEVELS.map((l) => (
              <ToggleGroupItem key={l.level} value={String(l.level)} className="h-auto min-w-0 flex-col gap-1 px-1 py-2 text-xs">
                <RobotAvatar level={l.level} size="sm" />
                <span className="max-w-full truncate">{l.name}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-col">
          <span className="font-display font-semibold">Time per vote</span>
          <span className="text-sm font-semibold text-muted-foreground">How long your team has to agree on each move.</span>
        </div>
        <ToggleGroup
          type="single"
          value={String(value.voteSeconds)}
          onValueChange={(seconds) => seconds && onChange({ ...value, voteSeconds: Number(seconds) })}
          className="grid grid-cols-4"
          aria-label="Time per vote"
        >
          {VOTE_SECONDS.map((s) => (
            <ToggleGroupItem key={s} value={String(s)} className="px-1">
              {s < 60 ? `${s}s` : `${s / 60} min`}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </div>
  );
}
