import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { ModeId, RoomRef } from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  CpuIcon,
  DicesIcon,
  HandIcon,
  LayoutGridIcon,
  type LucideIcon,
  MegaphoneIcon,
  PlusIcon,
  SwordsIcon,
  UsersIcon,
  UsersRoundIcon,
} from 'lucide-react';
import { type ReactNode, Suspense, useState } from 'react';
import { toast } from 'sonner';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { setupProps } from '@/lib/telemetry/play';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { HowToPlayButton } from '@/ui/kit/HelpSheet';
import { HrefLink } from '@/ui/kit/HrefLink';
import { InfoHint } from '@/ui/kit/InfoHint';
import { tintStyle } from '@/ui/kit/tints';
import { Skeleton } from '@/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { isModeId, MODE_ORDER, modeInfo, SetupFormFor } from '../modes/registry';
import { useOpenSession } from '../session/openSession';
import { configFor, currentSetup, useSetup } from './setupStore';

const MODE_ICONS: Record<ModeId, LucideIcon> = {
  standard: SwordsIcon,
  bughouse: UsersIcon,
  fourplayer: LayoutGridIcon,
  handbrain: HandIcon,
  simul: UsersRoundIcon,
  chaos: DicesIcon,
  chaosffa: DicesIcon,
};

/** A mode tile: solid color, ink outline and text, icon and seats tag on top, the name at the bottom. */
const TILE =
  'h-auto min-h-[104px] min-w-0 flex-col items-stretch justify-between gap-3 rounded-[18px] p-3.5 text-left text-ink sm:min-h-[124px] sm:p-4 [--press-depth:5px] [@media(max-height:700px)]:min-h-[84px] [@media(max-height:700px)]:p-3';

/**
 * Pick a mode and its settings. `withAction` adds the Open challenge / Open table button under them; wide lobbies
 * show it in the side column instead, where it stays in view on short windows.
 */
export function NewGamePanel({ room, mode, withAction }: { room: RoomRef; mode: ModeId; withAction: boolean }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const { configs, setConfig } = useSetup();
  // The mode the player tapped here (not the one the page opened with): its How to play opens once by itself.
  const [picked, setPicked] = useState<ModeId | null>(null);
  const setMode = (id: ModeId) => {
    setPicked(id);
    track('mode_pick', { mode: id });
    void navigate({ to: '/play', search: (s) => ({ ...s, mode: id }), replace: true });
  };
  const ui = modeInfo(mode);
  const name = t(ui.label);

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label={t`New game`}>
      <ToggleGroup
        type="single"
        aria-label={t`Mode`}
        value={mode}
        onValueChange={(id) => {
          if (isModeId(id)) setMode(id);
        }}
        className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-4"
      >
        {MODE_ORDER.map((id) => {
          const m = modeInfo(id);
          const Icon = MODE_ICONS[id];
          return (
            <ToggleGroupItem
              key={id}
              value={id}
              style={tintStyle(m.tint)}
              className={cn(
                TILE,
                'bg-(--tint) [--press-edge:color-mix(in_oklab,var(--tint)_50%,var(--ink))] data-[state=on]:bg-(--tint) data-[state=on]:text-ink data-[state=on]:[--press-edge:color-mix(in_oklab,var(--tint)_50%,var(--ink))]',
                'data-[state=on]:outline-3 data-[state=on]:outline-offset-3 data-[state=on]:outline-white data-[state=on]:outline-solid',
              )}
            >
              <TileTop icon={<Icon />} tag={t(m.seatsLabel)} />
              <span className="font-display text-lg leading-none font-normal tracking-normal normal-case sm:text-xl">{t(m.label)}</span>
            </ToggleGroupItem>
          );
        })}
        <HrefLink
          href="/computer"
          onClick={() => track('mode_pick', { mode: 'computer' })}
          style={tintStyle('computer')}
          className={cn(
            'press-3d arcade-edge flex bg-(--tint) outline-none [--press-edge:color-mix(in_oklab,var(--tint)_50%,var(--ink))] focus-visible:ring-4 focus-visible:ring-ring/60',
            TILE,
          )}
        >
          <TileTop icon={<CpuIcon />} tag={t`Solo`} />
          <span className="font-display text-lg leading-none sm:text-xl">
            <Trans>Vs computer</Trans>
          </span>
        </HrefLink>
      </ToggleGroup>

      <Suspense fallback={<Skeleton className="h-24" />}>
        <SetupFormFor
          mode={mode}
          value={configFor(configs, mode)}
          onChange={(config) => {
            setConfig(mode, config);
            track('setup_change', setupProps(currentSetup(mode)));
          }}
        />
      </Suspense>
      <HowToPlayButton
        title={msg`How to play ${name}`}
        illustration={ui.illustration}
        {...ui.howTo}
        firstTimeKey={picked === mode ? `mode:${mode}` : undefined}
        className="self-start"
      />
      {withAction && <OpenGameButton room={room} mode={mode} />}
    </section>
  );
}

/** The lobby's main action for the picked mode: an open challenge (1v1) or a table, with a line saying what happens next. */
export function OpenGameButton({ room, mode }: { room: RoomRef; mode: ModeId }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const openSession = useOpenSession();
  const ui = modeInfo(mode);
  const onError = (err: unknown) => toast.error(errorMessage(err));
  const challenge = useMutation(
    trpc.lobby.challenge.mutationOptions({
      onSuccess: () => {
        playSound('click');
        toast.success(t`Challenge is up! Anyone here can take it.`);
        track('challenge', { action: 'sent', mode });
      },
      onError,
    }),
  );
  const table = useMutation(
    trpc.sessions.create.mutationOptions({
      onSuccess: ({ id }) => {
        track('table', { action: 'opened', mode });
        openSession(id);
      },
      onError,
    }),
  );

  return (
    <div className="flex flex-col gap-3">
      {ui.start === 'challenge' ? (
        <Button size="lg" disabled={challenge.isPending} onClick={() => challenge.mutate({ room, to: null, setup: currentSetup(mode) })}>
          <MegaphoneIcon /> <Trans>Open challenge</Trans>
        </Button>
      ) : (
        <Button size="lg" disabled={table.isPending} onClick={() => table.mutate({ room, setup: currentSetup(mode) })}>
          <PlusIcon /> <Trans>Open table</Trans>
        </Button>
      )}
      <span className="flex items-center justify-center gap-1.5 text-center text-sm font-semibold text-muted-foreground">
        {ui.start === 'challenge' ? (
          <>
            <Trans>Anyone here can take it, or challenge a friend</Trans>
            <InfoHint title={msg`Open challenge or a friend?`}>
              <Trans>
                An open challenge is a game offer anyone in this room can accept. To play someone specific, tap Challenge next to their
                name: only they get the invite. It expires after 2 minutes.
              </Trans>
            </InfoHint>
          </>
        ) : (
          <>
            <Trans>Friends take seats, then you start</Trans>
            <InfoHint title={msg`What's a table?`}>
              <Trans>
                A table is a game waiting for players. You sit down first, friends pick the free seats, everyone taps Ready, and then you
                (the host) press Start.
              </Trans>
            </InfoHint>
          </>
        )}
      </span>
    </div>
  );
}

function TileTop({ icon, tag }: { icon: ReactNode; tag: string }) {
  return (
    <span className="flex items-start justify-between gap-2 [&>svg]:size-7 [&>svg]:shrink-0">
      {icon}
      <Chip className="min-w-0 shrink text-balance text-right whitespace-normal text-(--tint)">{tag}</Chip>
    </span>
  );
}
