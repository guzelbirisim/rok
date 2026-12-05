import { Trans, useLingui } from '@lingui/react/macro';
import type { ChesscomPendingLink } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ClipboardCopy, ExternalLink as ExternalIcon, Link2, Unlink } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { burstConfetti } from '@/lib/confetti';
import { openExternal } from '@/lib/external';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { CHESSCOM_SETTINGS_URL } from './chesscomView';

const USERNAME = /^[A-Za-z0-9_-]{3,25}$/;

/**
 * The chess.com row in Settings: link an account (a code in its chess.com Location proves it's
 * yours), or unlink it. Your profile then shows its ratings and games, ready to import.
 */
export function ChesscomAccount() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const status = useQuery(trpc.chesscom.link.queryOptions());
  const [open, setOpen] = useState(false);
  const [restart, setRestart] = useState(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: trpc.chesscom.link.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.profile.summary.pathKey() });
  };
  const unlink = useMutation(
    trpc.chesscom.unlink.mutationOptions({
      onSuccess: () => {
        toast(t`Unlinked`);
        setOpen(false);
        refresh();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  if (status.isPending) return <Skeleton className="h-20 rounded-[18px]" />;
  const linked = status.data?.linked ?? null;
  const linkedName = linked?.username ?? '';
  const pending = status.data?.pending ?? null;
  // A started link waits for its check; show the steps again until it's done or restarted.
  const showSteps = !linked && (open || (pending !== null && !restart));

  return (
    <Panel className="flex flex-col gap-4 p-4">
      <div className="flex items-center gap-3">
        <Link2 className="size-6 shrink-0 text-accent" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="arcade-label text-sm">
            <Trans>Chess.com account</Trans>
          </span>
          <span className="text-xs font-semibold text-muted-foreground">
            {status.isError
              ? errorMessage(status.error)
              : linked
                ? t`Linked as ${linkedName}. Your rating and games show on your profile.`
                : t`Show your rating and recent games on your profile`}
          </span>
        </div>
        {linked ? (
          <ConfirmButton
            size="sm"
            variant="secondary"
            title={t`Unlink chess.com?`}
            description={t`Your profile stops showing its rating and games. Games you imported stay.`}
            illustration="wavingHand"
            confirmLabel={t`Unlink`}
            disabled={unlink.isPending}
            onConfirm={() => unlink.mutate()}
          >
            <Unlink /> <Trans>Unlink</Trans>
          </ConfirmButton>
        ) : (
          !showSteps && (
            <Button size="sm" variant="accent" onClick={() => setOpen(true)} disabled={status.isError}>
              <Trans>Link</Trans>
            </Button>
          )
        )}
      </div>
      {showSteps &&
        (pending && !restart ? (
          <VerifyStep pending={pending} onRestart={() => setRestart(true)} onLinked={refresh} />
        ) : (
          <StartStep
            onStarted={() => {
              setRestart(false);
              refresh();
            }}
          />
        ))}
    </Panel>
  );
}

function StartStep({ onStarted }: { onStarted: () => void }) {
  const { t } = useLingui();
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
    <div className="flex flex-col gap-3 rounded-[14px] bg-muted p-3">
      <span className="text-sm font-semibold text-muted-foreground">
        <Trans>Type your chess.com username. Next you'll prove it's yours with a short code.</Trans>
      </span>
      <form onSubmit={submit} className="flex flex-col gap-2 min-[420px]:flex-row">
        <Input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={t`chess.com username`}
          aria-label={t`chess.com username`}
          autoComplete="off"
          spellCheck={false}
          className="flex-1"
        />
        <Button type="submit" disabled={!valid || start.isPending}>
          <Link2 /> {start.isPending ? <Trans>Checking…</Trans> : <Trans>Next</Trans>}
        </Button>
      </form>
    </div>
  );
}

function VerifyStep({ pending, onRestart, onLinked }: { pending: ChesscomPendingLink; onRestart: () => void; onLinked: () => void }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const [copied, setCopied] = useState(false);
  const name = pending.username;
  const verify = useMutation(
    trpc.chesscom.linkVerify.mutationOptions({
      onSuccess: (link) => {
        burstConfetti();
        playSound('win');
        const name = link.username;
        toast.success(t`Linked to ${name}!`);
        onLinked();
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(pending.code);
      setCopied(true);
      toast.success(t`Code copied!`);
    } catch {
      toast.error(t`Couldn't copy. Select the code and copy it by hand.`);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-[14px] bg-muted p-3">
      <div className="flex items-center gap-3">
        <Illustration name="key" className="size-12 shrink-0" float />
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-extrabold">
            <Trans>Prove it's you, {name}</Trans>
          </span>
          <span className="text-sm text-muted-foreground">
            <Trans>Three quick steps. You can remove the code after.</Trans>
          </span>
        </div>
      </div>
      <ol className="flex flex-col gap-3">
        <Step n={1} title={t`Copy your code`}>
          <div className="flex items-center gap-2">
            <code className="rounded-xl bg-ink px-3 py-2 font-display text-lg tracking-wider select-all">{pending.code}</code>
            <Button size="sm" variant="secondary" onClick={() => void copyCode()}>
              {copied ? <Check /> : <ClipboardCopy />} {copied ? <Trans>Copied</Trans> : <Trans>Copy</Trans>}
            </Button>
          </div>
        </Step>
        <Step n={2} title={t`Paste it in Location on chess.com, then save`}>
          <Button size="sm" variant="secondary" onClick={() => openExternal(CHESSCOM_SETTINGS_URL)}>
            <ExternalIcon /> <Trans>Open chess.com settings</Trans>
          </Button>
        </Step>
        <Step n={3} title={t`Come back and check`}>
          <Button onClick={() => verify.mutate()} disabled={verify.isPending}>
            <Check /> {verify.isPending ? <Trans>Checking…</Trans> : <Trans>I've saved it</Trans>}
          </Button>
        </Step>
      </ol>
      <button
        type="button"
        onClick={onRestart}
        className="self-start text-sm font-semibold text-muted-foreground underline-offset-4 hover:underline"
      >
        <Trans>Use another account</Trans>
      </button>
    </div>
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
