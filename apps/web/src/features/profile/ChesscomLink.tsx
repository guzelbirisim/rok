import type { ChesscomPendingLink } from '@chessdc/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ClipboardCopy, ExternalLink as ExternalIcon, Link2, Unlink } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { burstConfetti } from '@/lib/confetti';
import { openExternal } from '@/lib/external';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Input } from '@/ui/input';
import { Illustration } from '@/ui/kit/Illustration';
import { Skeleton } from '@/ui/skeleton';
import { Tip } from '@/ui/tooltip';
import { ChesscomGames } from './ChesscomGames';
import { ChesscomPlayerCard } from './ChesscomPlayerCard';
import { CHESSCOM_SETTINGS_URL } from './chesscomView';

const USERNAME = /^[A-Za-z0-9_-]{3,25}$/;

/** My chess.com: link an account (code in the profile Location), then show its stats and games. */
export function MyChesscom() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useQuery(trpc.chesscom.link.queryOptions());
  const [restart, setRestart] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: trpc.chesscom.link.queryKey() });
  const unlink = useMutation(
    trpc.chesscom.unlink.mutationOptions({
      onSuccess: () => {
        toast('Unlinked');
        void refresh();
        void queryClient.invalidateQueries({ queryKey: trpc.profile.summary.pathKey() });
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  if (status.isPending) return <Skeleton className="h-40 rounded-3xl" />;
  if (status.isError) return <Card className="text-muted-foreground">{errorMessage(status.error)}</Card>;

  const { linked, pending } = status.data;
  if (linked)
    return (
      <div className="flex flex-col gap-5">
        <ChesscomPlayerCard
          username={linked.username}
          action={
            <Tip label="Unlink">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Unlink chess.com"
                disabled={unlink.isPending}
                onClick={() => unlink.mutate()}
              >
                <Unlink />
              </Button>
            </Tip>
          }
        />
        <ChesscomGames username={linked.username} />
      </div>
    );
  if (pending && !restart)
    return (
      <VerifyStep
        pending={pending}
        onRestart={() => setRestart(true)}
        onLinked={() => {
          void refresh();
          void queryClient.invalidateQueries({ queryKey: trpc.profile.summary.pathKey() });
        }}
      />
    );
  return (
    <StartStep
      onStarted={() => {
        setRestart(false);
        void refresh();
      }}
    />
  );
}

function StartStep({ onStarted }: { onStarted: () => void }) {
  const trpc = useTRPC();
  const [username, setUsername] = useState('');
  const start = useMutation(
    trpc.chesscom.linkStart.mutationOptions({ onSuccess: onStarted, onError: (err) => toast.error(errorMessage(err)) }),
  );
  const valid = USERNAME.test(username.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    if (valid) start.mutate({ username: username.trim() });
  }

  return (
    <Card className="gap-4">
      <div className="flex items-center gap-3">
        <Illustration name="chessPawn" className="size-14 shrink-0" float />
        <div className="flex flex-col">
          <h2 className="font-display text-xl font-semibold">Link your chess.com</h2>
          <p className="text-sm text-muted-foreground">Show your ratings and import your games.</p>
        </div>
      </div>
      <form onSubmit={submit} className="flex flex-col gap-2 min-[420px]:flex-row">
        <Input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="chess.com username"
          aria-label="chess.com username"
          autoComplete="off"
          spellCheck={false}
          className="flex-1"
        />
        <Button type="submit" disabled={!valid || start.isPending}>
          <Link2 /> {start.isPending ? 'Checking…' : 'Next'}
        </Button>
      </form>
    </Card>
  );
}

function VerifyStep({ pending, onRestart, onLinked }: { pending: ChesscomPendingLink; onRestart: () => void; onLinked: () => void }) {
  const trpc = useTRPC();
  const [copied, setCopied] = useState(false);
  const verify = useMutation(
    trpc.chesscom.linkVerify.mutationOptions({
      onSuccess: (link) => {
        burstConfetti();
        playSound('win');
        toast.success(`Linked to ${link.username}!`);
        onLinked();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(pending.code);
      setCopied(true);
      toast.success('Code copied!');
    } catch {
      toast.error("Couldn't copy. Select the code and copy it by hand.");
    }
  }

  return (
    <Card className="gap-4">
      <div className="flex items-center gap-3">
        <Illustration name="key" className="size-14 shrink-0" float />
        <div className="flex min-w-0 flex-col">
          <h2 className="truncate font-display text-xl font-semibold">Prove it's you, {pending.username}</h2>
          <p className="text-sm text-muted-foreground">Three quick steps. You can remove the code after.</p>
        </div>
      </div>
      <ol className="flex flex-col gap-3">
        <Step n={1} title="Copy your code">
          <div className="flex items-center gap-2">
            <code className="rounded-xl bg-surface-2 px-3 py-2 font-display text-lg font-semibold tracking-wider select-all">
              {pending.code}
            </code>
            <Button size="sm" variant="secondary" onClick={() => void copyCode()}>
              {copied ? <Check /> : <ClipboardCopy />} {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </Step>
        <Step n={2} title="Paste it in Location on chess.com, then save">
          <Button size="sm" variant="secondary" onClick={() => openExternal(CHESSCOM_SETTINGS_URL)}>
            <ExternalIcon /> Open chess.com settings
          </Button>
        </Step>
        <Step n={3} title="Come back and check">
          <Button onClick={() => verify.mutate()} disabled={verify.isPending}>
            <Check /> {verify.isPending ? 'Checking…' : "I've saved it"}
          </Button>
        </Step>
      </ol>
      <button
        type="button"
        onClick={onRestart}
        className="self-start text-sm font-semibold text-muted-foreground underline-offset-4 hover:underline"
      >
        Use another account
      </button>
    </Card>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-display font-semibold text-accent-foreground">
        {n}
      </span>
      <div className="flex min-w-0 flex-col gap-2 pt-1">
        <span className="font-semibold">{title}</span>
        {children}
      </div>
    </li>
  );
}
