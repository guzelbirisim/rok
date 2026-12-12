import { Trans } from '@lingui/react/macro';
import { bucket, COUNT_EDGES, SECONDS_EDGES } from '@rok/shared';
import { useEffect, useRef, useState } from 'react';
import { RobotAvatar } from '@/lib/engine/RobotAvatar';
import { track } from '@/lib/telemetry';
import { useGameContext } from '@/lib/telemetry/context';
import { reasonSlug, timePreset } from '@/lib/telemetry/play';
import { useIsCompact } from '@/stores/layout';
import { ComputerGameView } from './ComputerGame';
import { ComputerSetup } from './ComputerSetup';
import { type ComputerGame, type ComputerSettings, loadGame, loadSettings, newGame, outcomeOf, storeGame, storeSettings } from './game';

/** /computer: level picker, or the game in progress (kept in localStorage so a reload resumes it). */
export function ComputerPage() {
  const [game, setGame] = useState<ComputerGame | null>(loadGame);
  const compact = useIsCompact();

  useEffect(() => storeGame(game), [game]);
  useEndTelemetry(game);
  useGameContext(game && { phase: game.end ? 'ended' : 'playing', plies: game.moves.length, startedAt: game.startedAt });

  const start = (settings: ComputerSettings) => {
    const next = newGame(settings, Date.now());
    track('game_start', { mode: 'computer', time: timePreset(next.clock ?? null), seats: 1, botLevel: next.level });
    setGame(next);
  };

  if (!game) {
    if (compact) {
      return (
        <div className="flex h-full items-center gap-4 p-4">
          <RobotAvatar level={loadSettings().level} size="lg" className="size-16" />
          <div className="flex flex-col">
            <span className="font-display text-2xl">
              <Trans>Play the computer</Trans>
            </span>
            <span className="text-sm text-muted-foreground">
              <Trans>Pick a bot in the full view</Trans>
            </span>
          </div>
        </div>
      );
    }
    return (
      <ComputerSetup
        onStart={(s) => {
          storeSettings(s);
          start(s);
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
      onRematch={() => start(loadSettings())}
    />
  );
}

/** game_end once per game, when it ends here (a game that was already over on load doesn't count). */
function useEndTelemetry(game: ComputerGame | null): void {
  const reported = useRef(game?.end ? game.id : null);
  useEffect(() => {
    const outcome = game && outcomeOf(game);
    if (!game?.end || !outcome || reported.current === game.id) return;
    reported.current = game.id;
    track('game_end', {
      mode: 'computer',
      reason: reasonSlug(game.end.termination),
      outcome,
      duration: bucket((Date.now() - game.startedAt) / 1000, SECONDS_EDGES),
      plies: bucket(game.moves.length, COUNT_EDGES),
    });
  }, [game]);
}
