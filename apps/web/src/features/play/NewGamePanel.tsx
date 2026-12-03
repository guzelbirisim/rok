import type { ModeId, RoomRef } from '@chessdc/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { MegaphoneIcon, PlusIcon } from 'lucide-react';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { Button } from '@/ui/button';
import { HowToPlayButton } from '@/ui/kit/HelpSheet';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { tintStyle } from '@/ui/kit/tints';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { isModeId, MODE_ORDER, modeInfo, SetupFormFor } from '../modes/registry';
import { useOpenSession } from '../session/openSession';
import { configFor, currentSetup, useSetup } from './setupStore';

/** Pick a mode and its settings, then open a challenge or a table. */
export function NewGamePanel({ room, mode }: { room: RoomRef; mode: ModeId }) {
  const trpc = useTRPC();
  const navigate = useNavigate();
  const openSession = useOpenSession();
  const { configs, setConfig } = useSetup();
  // The mode the player tapped here (not the one the page opened with): its How to play opens once by itself.
  const [picked, setPicked] = useState<ModeId | null>(null);
  const setMode = (id: ModeId) => {
    setPicked(id);
    void navigate({ to: '/play', search: (s) => ({ ...s, mode: id }), replace: true });
  };
  const ui = modeInfo(mode);
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const challenge = useMutation(
    trpc.lobby.challenge.mutationOptions({
      onSuccess: () => {
        playSound('click');
        toast.success('Challenge is up! Anyone here can take it.');
      },
      onError,
    }),
  );
  const table = useMutation(trpc.sessions.create.mutationOptions({ onSuccess: ({ id }) => openSession(id), onError }));

  return (
    <section
      style={tintStyle(ui.tint)}
      className="flex min-w-0 flex-col gap-4 rounded-3xl bg-[linear-gradient(170deg,color-mix(in_oklab,var(--tint)_28%,var(--card))_0%,var(--card)_55%)] p-4 shadow-soft"
    >
      <div className="flex items-center gap-3">
        <Illustration name={ui.illustration} className="size-14" />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="font-display text-2xl leading-tight font-semibold">New game</h2>
          <span className="text-sm font-semibold text-muted-foreground">
            {ui.label}: {ui.blurb} · {ui.seatsLabel}
          </span>
        </div>
        <HowToPlayButton
          title={`How to play ${ui.label}`}
          illustration={ui.illustration}
          {...ui.howTo}
          firstTimeKey={picked === mode ? `mode:${mode}` : undefined}
        />
      </div>

      <ToggleGroup
        type="single"
        aria-label="Mode"
        value={mode}
        onValueChange={(id) => {
          if (isModeId(id)) setMode(id);
        }}
        className="flex-nowrap overflow-x-auto pb-1 [scrollbar-width:none]"
      >
        {MODE_ORDER.map((id) => {
          const m = modeInfo(id);
          return (
            <ToggleGroupItem
              key={id}
              value={id}
              style={tintStyle(m.tint)}
              className="shrink-0 py-1.5 pr-3 pl-1.5 data-[state=on]:bg-(--tint) data-[state=on]:text-white data-[state=on]:[--press-edge:color-mix(in_oklab,var(--tint)_55%,black)]"
            >
              <Illustration name={m.illustration} className="size-8! drop-shadow-none" />
              {m.label}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>

      <Suspense fallback={<Skeleton className="h-44" />}>
        <SetupFormFor mode={mode} value={configFor(configs, mode)} onChange={(config) => setConfig(mode, config)} />
      </Suspense>

      {ui.start === 'challenge' ? (
        <div className="flex flex-col gap-1.5">
          <Button size="lg" disabled={challenge.isPending} onClick={() => challenge.mutate({ room, to: null, setup: currentSetup(mode) })}>
            <MegaphoneIcon /> Open challenge
          </Button>
          <span className="flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-muted-foreground">
            Anyone here can take it, or tap Play on a friend above
            <InfoHint title="Open challenge or a friend?">
              An open challenge is a game offer anyone in this room can accept. To play someone specific, tap Play under their picture: only
              they get the invite.
            </InfoHint>
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Button size="lg" disabled={table.isPending} onClick={() => table.mutate({ room, setup: currentSetup(mode) })}>
            <PlusIcon /> Open a table
          </Button>
          <span className="flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-muted-foreground">
            Friends take seats, then you start
            <InfoHint title="What's a table?">
              A table is a game waiting for players. You sit down first, friends pick the free seats, everyone taps Ready, and then you (the
              host) press Start.
            </InfoHint>
          </span>
        </div>
      )}
    </section>
  );
}
