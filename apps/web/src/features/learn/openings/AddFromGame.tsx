import type { LinePreview, RepertoireGameOption } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Plus } from 'lucide-react';
import { useState } from 'react';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { Chip } from '@/ui/kit/Chip';
import { Skeleton } from '@/ui/skeleton';
import { applyChoices, linePgn } from './lineChoice';

/**
 * "Add a line from one of your games": pick a recent game, see its opening moves with Stockfish's warnings,
 * keep your move or take Stockfish's for each warning, then save the line.
 */
export function AddFromGame({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const trpc = useTRPC();
  const [preview, setPreview] = useState<LinePreview | null>(null);
  const games = useQuery({ ...trpc.learn.repertoire.games.queryOptions(), enabled: open });
  const fromGame = useMutation(trpc.learn.repertoire.fromGame.mutationOptions({ onSuccess: setPreview }));

  function close(next: boolean) {
    if (!next) {
      setPreview(null);
      fromGame.reset();
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a line from a game</DialogTitle>
          <DialogDescription>
            {preview
              ? 'Your opening moves, up to where the game left the known lines.'
              : 'Pick a game. Rok keeps its opening moves and Stockfish checks yours.'}
          </DialogDescription>
        </DialogHeader>
        {preview ? (
          <PreviewStep preview={preview} onBack={() => setPreview(null)} onDone={() => close(false)} />
        ) : fromGame.isPending ? (
          <div className="flex flex-col items-center gap-2 py-4">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <span className="text-sm font-bold text-muted-foreground">Stockfish is checking your moves…</span>
          </div>
        ) : games.isPending ? (
          <Skeleton className="h-48 rounded-2xl" />
        ) : games.isError ? (
          <LoadError error={games.error} notFoundTitle="No games" onRetry={() => void games.refetch()} />
        ) : games.data.length === 0 ? (
          <p className="text-center font-bold text-muted-foreground">
            Play a game first. Games against friends, bots and imports all count.
          </p>
        ) : (
          <>
            {fromGame.isError && <p className="text-sm font-bold text-destructive">{fromGame.error.message}</p>}
            <ul className="flex flex-col gap-3">
              {games.data.map((g) => (
                <li key={g.id}>
                  <GameRow game={g} onPick={() => fromGame.mutate({ gameId: g.id })} />
                </li>
              ))}
            </ul>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function GameRow({ game, onPick }: { game: RepertoireGameOption; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="arcade-panel press-3d flex w-full items-center gap-3 p-3 text-left outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      <span className={cn('size-4 shrink-0 rounded-[5px] border-2 border-ink', game.color === 'white' ? 'bg-white' : 'bg-ink')} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-extrabold">vs {game.opponent}</span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {game.opening ?? 'Unknown opening'} · {new Date(game.endedAt).toLocaleDateString()}
        </span>
      </span>
      <Chip>{game.color === 'white' ? 'White' : 'Black'}</Chip>
    </button>
  );
}

function PreviewStep({ preview, onBack, onDone }: { preview: LinePreview; onBack: () => void; onDone: () => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  // For each warning, true = use Stockfish's move instead (the line then ends there).
  const [useBest, setUseBest] = useState<Record<number, boolean>>({});
  const add = useMutation(
    trpc.learn.repertoire.addLine.mutationOptions({
      onSuccess: (data) => {
        queryClient.setQueryData(trpc.learn.repertoire.get.queryKey(), data);
        onDone();
      },
    }),
  );
  const line = applyChoices(preview, useBest);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="arcade-label text-sm text-accent">
          {preview.name} · as {preview.color}
        </span>
        <span className="font-bold">{linePgn(line.sans)}</span>
      </div>
      {preview.warnings.length === 0 ? (
        <p className="text-sm font-bold text-primary">Stockfish is happy with all your moves.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {preview.warnings
            .filter((w) => line.cut === null || w.ply <= line.cut)
            .map((w) => (
              <li key={w.ply} className="arcade-panel flex flex-col gap-2 p-3">
                <span className="flex items-start gap-2 text-sm font-bold">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  Stockfish prefers {w.best.san} here. Your {w.played.san} gives away about {w.drop}% of your winning chances.
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant={useBest[w.ply] ? 'secondary' : 'primary'}
                    onClick={() => setUseBest({ ...useBest, [w.ply]: false })}
                  >
                    Keep {w.played.san}
                  </Button>
                  <Button
                    size="sm"
                    variant={useBest[w.ply] ? 'primary' : 'secondary'}
                    onClick={() => setUseBest({ ...useBest, [w.ply]: true })}
                  >
                    Use {w.best.san}
                  </Button>
                </div>
              </li>
            ))}
        </ul>
      )}
      {add.isError && <p className="text-sm font-bold text-destructive">{add.error.message}</p>}
      <div className="flex flex-wrap justify-between gap-x-2 gap-y-3">
        <Button variant="quiet" onClick={onBack}>
          <ArrowLeft /> Other game
        </Button>
        <Button
          disabled={add.isPending}
          onClick={() => add.mutate({ kind: 'moves', color: preview.color, moves: line.moves, name: preview.name, source: line.source })}
        >
          <Plus /> Add {line.positions} {line.positions === 1 ? 'position' : 'positions'}
        </Button>
      </div>
    </div>
  );
}
