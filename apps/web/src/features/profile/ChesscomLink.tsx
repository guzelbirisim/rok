import { Trans, useLingui } from '@lingui/react/macro';
import type { ChesscomPendingLink } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { Check, ClipboardCopy, ExternalLink as ExternalIcon, Link2, Unlink } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { copyText, useCanCopy } from '@/lib/clipboard';
import { burstConfetti } from '@/lib/confetti';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button, type ButtonProps } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog';
import { Input } from '@/ui/input';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { ExternalLink } from '@/ui/kit/ExternalLink';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { CHESSCOM_SETTINGS_URL } from './chesscomView';

const USERNAME = /^[A-Za-z0-9_-]{3,25}$/;

/** Refetches what linking changes: the link status and every profile summary. */
function useRefreshLink() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: trpc.chesscom.link.queryKey() });
    void queryClient.invalidateQueries({ queryKey: trpc.profile.summary.pathKey() });
  };
}

/**
 * The chess.com row in Settings: link an account (a code in its chess.com Location proves it's
 * yours), or unlink it. Your profile then shows its ratings and games, ready to import.
 */
export function ChesscomAccount() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const status = useQuery(trpc.chesscom.link.queryOptions());
  const [open, setOpen] = useState(false);
  const refresh = useRefreshLink();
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

  const linked = status.data?.linked ?? null;
  const pending = status.data?.pending ?? null;
  // A link started earlier shows its steps again. They stay open even if the server forgets it (a restart):
  // the code never changes, so the player can still check it.
  if (!open && !linked && pending) setOpen(true);
  if (status.isPending) return <Skeleton className="h-20 rounded-[18px]" />;
  const linkedName = linked?.username ?? '';
  const showSteps = !linked && open;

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
      {showSteps && <LinkSteps serverPending={pending} onLinked={refresh} />}
    </Panel>
  );
}

/** "Link" that opens the chess.com link steps in a dialog, right where the player is. */
export function ChesscomLinkButton({ children, ...button }: Omit<ButtonProps, 'onClick' | 'asChild'>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button {...button} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <ChesscomLinkDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

function ChesscomLinkDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const trpc = useTRPC();
  const status = useQuery({ ...trpc.chesscom.link.queryOptions(), enabled: open });
  const refresh = useRefreshLink();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-4 max-sm:p-4">
        <div className="flex flex-col gap-1">
          <DialogTitle className="arcade-title">
            <Trans>Link chess.com</Trans>
          </DialogTitle>
          <DialogDescription className="text-sm font-semibold">
            <Trans>Show your rating and recent games on your profile</Trans>
          </DialogDescription>
        </div>
        {status.isPending ? (
          <Skeleton className="h-40 rounded-[14px]" />
        ) : status.isError ? (
          <p className="text-sm font-semibold text-destructive">{errorMessage(status.error)}</p>
        ) : (
          <LinkSteps
            serverPending={status.data.pending}
            onLinked={() => {
              refresh();
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Type a username, then prove it with the code. The attempt lives here too, not only on the server, so a
 * deploy between "Next" and "Check" doesn't lose the steps; the server checks by username either way.
 */
function LinkSteps({ serverPending, onLinked }: { serverPending: ChesscomPendingLink | null; onLinked: () => void }) {
  const [attempt, setAttempt] = useState<ChesscomPendingLink | null>(null);
  const [restart, setRestart] = useState(false);
  const current = attempt ?? (restart ? null : serverPending);
  if (current) {
    return (
      <VerifyStep
        pending={current}
        onRestart={() => {
          setAttempt(null);
          setRestart(true);
        }}
        onLinked={onLinked}
      />
    );
  }
  return (
    <StartStep
      onStarted={(link) => {
        setAttempt(link);
        setRestart(false);
      }}
    />
  );
}

function StartStep({ onStarted }: { onStarted: (link: ChesscomPendingLink) => void }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const start = useMutation(
    trpc.chesscom.linkStart.mutationOptions({
      onSuccess: (link) => {
        queryClient.setQueryData(trpc.chesscom.link.queryKey(), (old) => old && { ...old, pending: link });
        onStarted(link);
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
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

/**
 * chess.com's public data shows a saved Location only after a few minutes, so a "not there yet" answer is
 * checked again every minute for a while, as long as the page is in view.
 */
const RECHECK_MS = 60_000;
const RECHECKS = 15;

function VerifyStep({ pending, onRestart, onLinked }: { pending: ChesscomPendingLink; onRestart: () => void; onLinked: () => void }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const canCopy = useCanCopy();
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
    }),
  );
  const [rechecks, setRechecks] = useState(0);
  const notYet = verify.error instanceof TRPCClientError && verify.error.data?.code === 'CONFLICT';
  const rechecking = notYet && rechecks < RECHECKS;
  useEffect(() => {
    if (!rechecking || verify.isPending) return;
    const id = window.setTimeout(() => {
      if (document.visibilityState === 'visible') verify.mutate({ username: pending.username });
      setRechecks((n) => n + 1);
    }, RECHECK_MS);
    return () => window.clearTimeout(id);
  }, [rechecking, verify.isPending, verify.mutate, pending.username]);

  function check() {
    setRechecks(0);
    verify.mutate({ username: pending.username });
  }

  async function copyCode() {
    if (await copyText(pending.code)) {
      setCopied(true);
      toast.success(t`Code copied!`);
    } else toast.error(t`Couldn't copy. Select the code and copy it by hand.`);
  }

  return (
    <div className="flex flex-col gap-4 rounded-[14px] bg-muted p-3">
      <div className="flex items-center gap-3">
        <Illustration name="key" className="size-12 shrink-0" float />
        <div className="flex min-w-0 flex-col">
          <span className="font-extrabold wrap-break-word">
            <Trans>Prove it's you, {name}</Trans>
          </span>
          <span className="text-sm text-muted-foreground">
            <Trans>Three quick steps. You can remove the code after.</Trans>
          </span>
        </div>
      </div>
      <ol className="flex flex-col gap-4">
        <Step n={1} title={t`Open your chess.com profile settings`}>
          <Button asChild size="sm" variant="secondary" className="self-start">
            <ExternalLink href={CHESSCOM_SETTINGS_URL}>
              <ExternalIcon /> <Trans>Open chess.com settings</Trans>
            </ExternalLink>
          </Button>
        </Step>
        <Step n={2} title={t`Put this code in Location`}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
            <code
              translate="no"
              className="rounded-xl border-3 border-ink bg-ink px-4 py-2 font-display text-2xl tracking-wider text-star select-all"
            >
              {pending.code}
            </code>
            {canCopy && (
              <Button size="sm" variant="secondary" onClick={() => void copyCode()}>
                {copied ? <Check /> : <ClipboardCopy />} {copied ? <Trans>Copied</Trans> : <Trans>Copy</Trans>}
              </Button>
            )}
          </div>
        </Step>
        <Step n={3} title={t`Save, then press Check`}>
          <Button className="self-start" onClick={check} disabled={verify.isPending}>
            <Check /> {verify.isPending ? <Trans>Checking…</Trans> : <Trans context="verify a code">Check</Trans>}
          </Button>
          {/* In place, not a toast: it says what to fix on chess.com, and the player may need it a while. */}
          {verify.isError && !verify.isPending && (
            <p role="alert" className="text-sm font-semibold text-warning">
              {errorMessage(verify.error)}
            </p>
          )}
          {rechecking && !verify.isPending && (
            <p className="text-sm text-muted-foreground">
              <Trans>Checking again every minute while this stays open.</Trans>
            </p>
          )}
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

function Step({ n, title, children }: { n: number; title: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-display font-semibold text-accent-foreground">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
        <span className="font-semibold">{title}</span>
        {children}
      </div>
    </li>
  );
}
