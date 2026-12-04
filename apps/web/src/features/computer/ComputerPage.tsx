import { useEffect, useState } from 'react';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { useIsCompact } from '@/stores/layout';
import { ComputerGameView } from './ComputerGame';
import { ComputerSetup } from './ComputerSetup';
import { type ComputerGame, loadGame, loadSettings, newGame, storeGame, storeSettings } from './game';

/** /computer: level picker, or the game in progress (kept in localStorage so a reload resumes it). */
export function ComputerPage() {
  const [game, setGame] = useState<ComputerGame | null>(loadGame);
  const compact = useIsCompact();

  useEffect(() => storeGame(game), [game]);

  if (!game) {
    if (compact) {
      return (
        <div className="flex h-full items-center gap-4 p-4">
          <RobotAvatar level={loadSettings().level} size="lg" className="size-16" />
          <div className="flex flex-col">
            <span className="font-display text-2xl">Play the computer</span>
            <span className="text-sm text-muted-foreground">Pick a bot in the full view</span>
          </div>
        </div>
      );
    }
    return (
      <ComputerSetup
        onStart={(s) => {
          storeSettings(s);
          setGame(newGame(s, Date.now()));
        }}
      />
    );
  }
  return (
    <ComputerGameView
      // A fresh view per game resets its save state and celebration.
      key={game.id}
      game={game}
      setGame={setGame}
      onSetup={() => setGame(null)}
      onRematch={() => setGame(newGame(loadSettings(), Date.now()))}
    />
  );
}
