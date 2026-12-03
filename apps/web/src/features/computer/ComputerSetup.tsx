import { AI_LEVELS, type AiLevel } from '@chessdc/rules';
import { Check, Lightbulb, Play, Shuffle, Undo2 } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { defaultPieces } from 'react-chessboard';
import { EngineCredit } from '@/lib/engine/EngineCredit';
import { LevelMeter, levelTint, RobotAvatar } from '@/lib/engine/RobotAvatar';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { InfoHint } from '@/ui/kit';
import { Illustration } from '@/ui/kit/Illustration';
import { tintStyle } from '@/ui/kit/tints';
import { Switch } from '@/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { type ComputerSettings, loadSettings } from './game';

/** Who each level suits, in a few words. */
const LEVEL_FOR: Record<number, string> = {
  1: 'Just learned the moves',
  2: 'Knows the basics',
  3: 'Plays for fun',
  4: 'Getting better',
  5: 'Club player',
  6: 'Strong club player',
  7: 'Tournament player',
  8: 'Very tough',
};

/** Pick a level (one robot card each), a color and the helpers, then play. */
export function ComputerSetup({ onStart }: { onStart: (settings: ComputerSettings) => void }) {
  const [s, setS] = useState(loadSettings);
  return (
    <div className="flex flex-col gap-5 pt-2">
      <header className="flex items-center gap-4">
        <Illustration name="robot" className="size-16 sm:size-20" float />
        <div className="flex flex-col">
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">Play the computer</h1>
          <p className="font-semibold text-muted-foreground">From comfy to scary. Pick your robot!</p>
        </div>
      </header>

      <div className="-mb-2 flex items-center gap-2">
        <h2 className="font-display text-lg font-semibold">Pick your robot</h2>
        <InfoHint title="Which level?">
          The number is a rough rating, like the ones chess sites use. Most beginners are around 400 to 800. Start low and move up when you
          win.
        </InfoHint>
      </div>
      <fieldset aria-label="Level" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {AI_LEVELS.map((l) => (
          <LevelCard key={l.level} level={l} selected={s.level === l.level} onSelect={() => setS({ ...s, level: l.level })} />
        ))}
      </fieldset>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="gap-3 p-4">
          <h2 className="font-display text-lg font-semibold">You play</h2>
          <ToggleGroup
            type="single"
            value={s.color}
            onValueChange={(value) => {
              if (value) setS({ ...s, color: value as ComputerSettings['color'] });
            }}
            className="grid grid-cols-3"
            aria-label="Your color"
          >
            <ColorOption value="white" label="White" icon={<PieceIcon piece="wK" />} />
            <ColorOption value="random" label="Random" icon={<Shuffle className="size-8! text-candy-yellow" />} />
            <ColorOption value="black" label="Black" icon={<PieceIcon piece="bK" />} />
          </ToggleGroup>
          <p className="text-sm text-muted-foreground">White moves first. Random picks for you.</p>
        </Card>
        <Card className="gap-1 p-2">
          <HelperRow
            icon={<Lightbulb />}
            tint="yellow"
            title="Hints"
            hint="Ask for the best move when stuck"
            more="Shows an arrow for the move the computer likes best in your position. The game counts how many you used."
            checked={s.hints}
            onCheckedChange={(hints) => setS({ ...s, hints })}
          />
          <HelperRow
            icon={<Undo2 />}
            tint="sky"
            title="Takebacks"
            hint="Undo your last move"
            more="Takes back your last move and the computer's reply, so you can try something else."
            checked={s.takebacks}
            onCheckedChange={(takebacks) => setS({ ...s, takebacks })}
          />
        </Card>
      </div>

      <div className="flex flex-col items-center gap-3">
        <Button size="lg" className="w-full max-w-sm" onClick={() => onStart(s)}>
          <Play /> Play
        </Button>
        <EngineCredit />
      </div>
    </div>
  );
}

function LevelCard({ level, selected, onSelect }: { level: AiLevel; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      style={tintStyle(levelTint(level.level))}
      className={cn(
        'press-3d relative flex flex-col items-center gap-2 rounded-3xl bg-card p-3 pt-4 text-center outline-none [--press-depth:4px] [--press-edge:color-mix(in_oklab,var(--tint)_35%,black)] focus-visible:ring-4 focus-visible:ring-ring/60',
        'ring-2 ring-transparent transition-[background-color,box-shadow]',
        selected && 'bg-[color-mix(in_oklab,var(--tint)_22%,var(--card))] ring-(--tint)',
      )}
    >
      {selected && (
        <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-(--tint) text-white">
          <Check className="size-4" strokeWidth={3} />
        </span>
      )}
      <RobotAvatar level={level.level} size="md" />
      <span className="font-display text-lg leading-tight font-semibold">{level.name}</span>
      <LevelMeter level={level.level} />
      <span className="text-sm leading-tight">{LEVEL_FOR[level.level]}</span>
      <span className="text-xs font-semibold text-muted-foreground">Rating {level.strength}</span>
    </button>
  );
}

function PieceIcon({ piece }: { piece: 'wK' | 'bK' }) {
  return <span className="block size-10 drop-shadow-[0_2px_0_rgb(0_0_0/0.35)] [&_svg]:size-full">{defaultPieces[piece]?.()}</span>;
}

function ColorOption({ value, label, icon }: { value: string; label: string; icon: ReactNode }) {
  return (
    <ToggleGroupItem value={value} className="h-auto flex-col gap-1 py-3">
      {icon}
      {label}
    </ToggleGroupItem>
  );
}

function HelperRow({
  icon,
  tint,
  title,
  hint,
  more,
  checked,
  onCheckedChange,
}: {
  icon: ReactNode;
  tint: 'yellow' | 'sky';
  title: string;
  hint: string;
  /** The longer explanation behind the "?". */
  more: string;
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 rounded-2xl p-2.5 transition-colors hover:bg-white/4">
      <span
        style={tintStyle(tint)}
        className="grid size-11 shrink-0 place-items-center rounded-2xl bg-(--tint) text-background shadow-[0_3px_0_color-mix(in_oklab,var(--tint)_55%,black)] [&_svg]:size-5.5"
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <label htmlFor={id} className="cursor-pointer font-display text-lg font-semibold">
            {title}
          </label>
          <InfoHint title={title}>{more}</InfoHint>
        </span>
        <label htmlFor={id} className="cursor-pointer text-sm text-muted-foreground">
          {hint}
        </label>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}
