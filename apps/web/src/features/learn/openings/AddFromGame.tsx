import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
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
  const { t } = useLingui();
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
          {/* px-8 keeps the centered title clear of the close button. */}
          <DialogTitle className="px-8">
            <Trans>Add a line from a game</Trans>
          </DialogTitle>
          <DialogDescription>
            {preview
              ? t`Your opening moves, up to where the game left the known lines.`
              : t`Pick a game. Rok keeps its opening moves and Stockfish checks yours.`}
          </DialogDescription>
        </DialogHeader>
        {preview ? (
          <PreviewStep preview={preview} onBack={() => setPreview(null)} onDone={() => close(false)} />
        ) : fromGame.isPending ? (
          <div className="flex flex-col items-center gap-2 py-4">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <span className="text-sm font-bold text-muted-foreground">
              <Trans>Stockfish is checking your moves…</Trans>
            </span>
          </div>
        ) : games.isPending ? (
          <Skeleton className="h-48 rounded-2xl" />
        ) : games.isError ? (
          <LoadError error={games.error} notFoundTitle={t`No games`} onRetry={() => void games.refetch()} />
        ) : games.data.length === 0 ? (
          <p className="text-center font-bold text-muted-foreground">
            <Trans>Play a game first. Games against friends, bots and imports all count.</Trans>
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
  const { t, i18n } = useLingui();
  const opponent = game.opponent;
  return (
    <button
      type="button"
      onClick={onPick}
      className="arcade-panel press-3d flex w-full items-center gap-3 p-3 text-left outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      <span className={cn('size-4 shrink-0 rounded-[5px] border-2 border-ink', game.color === 'white' ? 'bg-white' : 'bg-ink')} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-extrabold">
          <Trans>vs {opponent}</Trans>
        </span>
        <span className="truncate text-xs font-bold text-muted-foreground">
          {game.opening ?? t`Unknown opening`} · {i18n.date(new Date(game.endedAt))}
        </span>
      </span>
      <Chip>{game.color === 'white' ? t`White` : t`Black`}</Chip>
    </button>
  );
}

function PreviewStep({ preview, onBack, onDone }: { preview: LinePreview; onBack: () => void; onDone: () => void }) {
  const { t } = useLingui();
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
  const name = preview.name;
  const positions = line.positions;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <span className="arcade-label text-sm text-accent">
          {preview.color === 'white' ? <Trans>{name} · as White</Trans> : <Trans>{name} · as Black</Trans>}
        </span>
        <span className="font-bold">{linePgn(line.sans)}</span>
      </div>
      {preview.warnings.length === 0 ? (
        <p className="text-sm font-bold text-primary">
          <Trans>Stockfish is happy with all your moves.</Trans>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {preview.warnings
            .filter((w) => line.cut === null || w.ply <= line.cut)
            .map((w) => {
              const best = w.best.san;
              const played = w.played.san;
              const drop = w.drop;
              return (
                <li key={w.ply} className="arcade-panel flex flex-col gap-2 p-3">
                  <span className="flex items-start gap-2 text-sm font-bold">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                    <Trans>
                      Stockfish prefers {best} here. Your {played} gives away about {drop}% of your winning chances.
                    </Trans>
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      variant={useBest[w.ply] ? 'secondary' : 'primary'}
                      onClick={() => setUseBest({ ...useBest, [w.ply]: false })}
                    >
                      <Trans>
                        Keep <span className="normal-case">{played}</span>
                      </Trans>
                    </Button>
                    <Button
                      size="sm"
                      variant={useBest[w.ply] ? 'primary' : 'secondary'}
                      onClick={() => setUseBest({ ...useBest, [w.ply]: true })}
                    >
                      <Trans>
                        Use <span className="normal-case">{best}</span>
                      </Trans>
                    </Button>
                  </div>
                </li>
              );
            })}
        </ul>
      )}
      {add.isError && <p className="text-sm font-bold text-destructive">{add.error.message}</p>}
      <div className="flex flex-wrap justify-between gap-x-2 gap-y-3">
        <Button variant="quiet" onClick={onBack}>
          <ArrowLeft /> <Trans>Other game</Trans>
        </Button>
        <Button
          disabled={add.isPending}
          onClick={() => add.mutate({ kind: 'moves', color: preview.color, moves: line.moves, name: preview.name, source: line.source })}
        >
          <Plus /> {t`${plural(positions, { one: 'Add # position', other: 'Add # positions' })}`}
        </Button>
      </div>
    </div>
  );
}
