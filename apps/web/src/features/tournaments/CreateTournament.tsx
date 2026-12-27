import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  ARENA_MINUTES,
  type CreateTournamentInput,
  type PublicUser,
  ROUND_ROBIN_PLAYERS,
  type RoomRef,
  type TimeControl,
  type TournamentFormat,
} from '@rok/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CheckIcon, SparklesIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import type { IllustrationName } from '@/assets/illustrations';
import { playSound } from '@/lib/sound';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useUser } from '@/stores/session';
import { Button } from '@/ui/button';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/ui/drawer';
import { Input } from '@/ui/input';
import { InfoHint } from '@/ui/kit';
import { Illustration } from '@/ui/kit/Illustration';
import { type Tint, tintStyle } from '@/ui/kit/tints';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { TimeControlPicker } from '../modes/shared/TimeControlPicker';
import { PeoplePanel } from '../play/PeoplePanel';
import { useRoom } from '../room/RoomProvider';
import { FormatHowTo } from './FormatHowTo';
import { FORMAT_ART } from './format';
import { FORMAT_HELP, HINTS } from './howTo';

const FORMATS: { id: TournamentFormat; title: MessageDescriptor; blurb: MessageDescriptor; tint: Tint; illustration: IllustrationName }[] =
  [
    {
      id: 'arena',
      title: msg`Arena`,
      blurb: msg`Nonstop games against the clock. Win streaks score double!`,
      tint: 'orange',
      illustration: FORMAT_ART.arena,
    },
    {
      id: 'roundRobin',
      title: msg`Round robin`,
      blurb: msg`Everyone plays everyone once, round by round.`,
      tint: 'grape',
      illustration: FORMAT_ART.roundRobin,
    },
  ];

const DURATIONS = [10, 20, 30, 45, 60, 90, 120].filter((m) => m >= ARENA_MINUTES.min && m <= ARENA_MINUTES.max);
const DELAYS = [0, 1, 3, 5, 10];

/** The "new tournament" sheet: pick a format, then its few settings. */
export function CreateTournament({ room, memberCount, trigger }: { room: RoomRef; memberCount: number; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent className="mx-auto max-w-2xl">
        {open && <CreateForm room={room} memberCount={memberCount} onDone={() => setOpen(false)} />}
      </DrawerContent>
    </Drawer>
  );
}

function CreateForm({ room, memberCount, onDone }: { room: RoomRef; memberCount: number; onDone: () => void }) {
  const snapshot = useRoom().snapshot;
  const { t } = useLingui();
  const me = useUser();
  const trpc = useTRPC();
  const navigate = useNavigate();
  const [format, setFormat] = useState<TournamentFormat>('arena');
  const [timeControl, setTimeControl] = useState<TimeControl>({ initialMs: 180_000, incrementMs: 2_000 });
  const [durationMinutes, setDuration] = useState(30);
  const [startDelayMinutes, setDelay] = useState(0);
  const [name, setName] = useState('');
  // Small rooms start with everyone picked; in a big one you pick your friends.
  const [picked, setPicked] = useState<PublicUser[]>(() => {
    const others = (snapshot?.members ?? []).filter((m) => m.id !== me.id);
    return memberCount <= ROUND_ROBIN_PLAYERS.max ? [me, ...others].slice(0, ROUND_ROBIN_PLAYERS.max) : [me];
  });
  const toggle = (u: PublicUser) => setPicked((p) => (p.some((x) => x.id === u.id) ? p.filter((x) => x.id !== u.id) : [...p, u]));
  const playerIds = picked.map((u) => u.id);

  const create = useMutation(
    trpc.tournaments.create.mutationOptions({
      onSuccess: ({ id }) => {
        playSound('notify');
        onDone();
        void navigate({ to: '/tournaments/$id', params: { id } });
      },
      onError: (err) => toast.error(errorMessage(err)),
    }),
  );

  const rrCount = playerIds.length;
  const rrMax = ROUND_ROBIN_PLAYERS.max;
  const rrMin = ROUND_ROBIN_PLAYERS.min;
  const myName = me.name;
  const hoursLabel = (m: number) => {
    const hours = `${Math.floor(m / 60)}${m % 60 ? '½' : ''}`;
    return t`${hours} h`;
  };
  const rrOk = rrCount >= ROUND_ROBIN_PLAYERS.min && rrCount <= ROUND_ROBIN_PLAYERS.max;
  // The default name in the host's language; the server's own default is English.
  const defaultName = format === 'arena' ? t`${myName}'s Arena` : t`${myName}'s Round Robin`;
  const trimmed = name.trim() || defaultName.slice(0, 40);
  const input: CreateTournamentInput =
    format === 'arena'
      ? { format, room, name: trimmed, timeControl, durationMinutes, startDelayMinutes }
      : { format, room, name: trimmed, timeControl, playerIds };

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <DrawerHeader className="text-left">
        <DrawerTitle className="font-display text-2xl">
          <Trans>New tournament</Trans>
        </DrawerTitle>
        <DrawerDescription>
          <Trans>Pick how you want to play.</Trans>
        </DrawerDescription>
      </DrawerHeader>
      <div className="-mx-1 flex min-h-0 flex-col gap-5 overflow-y-auto px-1 pb-1">
        <div role="radiogroup" aria-label={t`Format`} className="grid grid-cols-2 gap-3">
          {FORMATS.map((f) => {
            const on = f.id === format;
            return (
              // biome-ignore lint/a11y/useSemanticElements: big illustrated cards act as a radio group
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setFormat(f.id)}
                style={tintStyle(f.tint)}
                className={cn(
                  'group press-3d relative isolate flex min-h-36 flex-col justify-end overflow-hidden rounded-3xl p-3 text-left text-white outline-none [--press-edge:color-mix(in_oklab,var(--tint)_50%,black)] focus-visible:ring-4 focus-visible:ring-ring/70',
                  'bg-[linear-gradient(150deg,color-mix(in_oklab,var(--tint)_88%,white)_0%,var(--tint)_45%,color-mix(in_oklab,var(--tint)_72%,black)_100%)]',
                  on ? 'ring-4 ring-white/90' : 'opacity-70 saturate-50 hover:opacity-100 hover:saturate-100',
                )}
              >
                <span aria-hidden className="absolute -top-10 -left-6 -z-10 size-32 rounded-full bg-white/18 blur-sm" />
                <span aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-linear-to-t from-black/25 to-transparent" />
                <Illustration
                  name={f.illustration}
                  className="absolute -top-1 -right-2 size-16 rotate-6 transition-transform group-hover:scale-110 sm:size-20"
                />
                {on && (
                  <span className="absolute top-2 left-2 grid size-6 place-items-center rounded-full bg-white text-zinc-900">
                    <CheckIcon className="size-4" strokeWidth={3} />
                  </span>
                )}
                <span className="font-display text-xl leading-tight font-semibold [text-shadow:0_2px_0_rgb(0_0_0/0.22)]">{t(f.title)}</span>
                <span className="text-xs font-semibold text-white/90 sm:text-sm">{t(f.blurb)}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-start gap-3 rounded-2xl bg-surface-2 px-3 py-2.5">
          <p className="flex-1 text-sm font-semibold text-muted-foreground">{t(FORMAT_HELP[format].summary)}</p>
          <FormatHowTo format={format} size="sm" />
        </div>

        <TimeControlPicker
          value={timeControl}
          allowUntimed={false}
          onChange={(tc) => {
            if (tc) setTimeControl(tc);
          }}
        />
        <p className="text-xs font-bold text-muted-foreground">
          <Trans>Every game here is rated.</Trans>
        </p>

        {format === 'arena' ? (
          <>
            <Field label={t`How long`} hint={t(HINTS.arenaLength)}>
              <Chips
                label={t`Duration`}
                value={String(durationMinutes)}
                options={DURATIONS.map((m) => ({
                  value: String(m),
                  label: m >= 60 ? hoursLabel(m) : t`${m} min`,
                }))}
                onChange={(v) => setDuration(Number(v))}
              />
            </Field>
            <Field label={t`Starts`} hint={t(HINTS.arenaStart)}>
              <Chips
                label={t`Start`}
                value={String(startDelayMinutes)}
                options={DELAYS.map((m) => ({ value: String(m), label: m === 0 ? t`When I say` : t`In ${m} min` }))}
                onChange={(v) => setDelay(Number(v))}
              />
            </Field>
          </>
        ) : (
          <Field label={t`Players (${rrCount}/${rrMax})`} hint={t(HINTS.players)}>
            <div className="flex flex-wrap gap-2">
              {picked.map((u) => {
                const name = u.name;
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={u.id === me.id}
                    aria-label={u.id === me.id ? t`You` : t`Remove ${name}`}
                    onClick={() => toggle(u)}
                    className="flex w-20 flex-col items-center gap-1 rounded-2xl bg-[color-mix(in_oklab,var(--candy-grape)_25%,var(--card))] p-2 ring-2 ring-candy-grape outline-none transition focus-visible:ring-4 focus-visible:ring-ring/60"
                  >
                    <span className="relative">
                      <UserAvatar user={u} size="md" />
                      <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-candy-grape text-white">
                        <CheckIcon className="size-3" strokeWidth={3} />
                      </span>
                    </span>
                    <span className="w-full truncate text-center text-xs font-semibold">{u.id === me.id ? t`You` : name}</span>
                  </button>
                );
              })}
            </div>
            <PeoplePanel
              room={room}
              plain
              title={<Trans>Add from the room</Trans>}
              className="mt-2 rounded-2xl bg-surface-2 p-3"
              action={({ user }) => {
                const on = picked.some((p) => p.id === user.id);
                const name = user.name;
                return (
                  <Button
                    size="sm"
                    variant={on ? 'secondary' : 'primary'}
                    aria-pressed={on}
                    aria-label={on ? t`Remove ${name}` : t`Add ${name}`}
                    disabled={!on && rrCount >= rrMax}
                    onClick={() => toggle(user)}
                  >
                    {on && <CheckIcon />}
                    {on ? <Trans>Added</Trans> : <Trans>Add</Trans>}
                  </Button>
                );
              }}
            />
            {!rrOk && (
              <span className="text-sm font-semibold text-candy-coral">
                <Trans>
                  Pick {rrMin} to {rrMax} players. More friends can join the room first.
                </Trans>
              </span>
            )}
          </Field>
        )}

        <Field label={t`Name (optional)`}>
          <Input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={defaultName} />
        </Field>
      </div>
      <Button size="lg" disabled={create.isPending || (format === 'roundRobin' && !rrOk)} onClick={() => create.mutate(input)}>
        <SparklesIcon /> {format === 'arena' ? <Trans>Create arena</Trans> : <Trans>Create round robin</Trans>}
      </Button>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const { t, i18n } = useLingui();
  const lower = label.toLocaleLowerCase(i18n.locale);
  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-1.5">
        <span className="arcade-label text-xs text-muted-foreground">{label}</span>
        {hint && <InfoHint label={t`About ${lower}`}>{hint}</InfoHint>}
      </span>
      {children}
    </div>
  );
}

function Chips({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(v) => {
        if (v) onChange(v);
      }}
      className="flex flex-wrap gap-x-2 gap-y-3"
    >
      {options.map((o) => (
        <ToggleGroupItem
          key={o.value}
          value={o.value}
          className="px-3 py-1.5 data-[state=on]:bg-candy-orange data-[state=on]:text-zinc-900 data-[state=on]:[--press-edge:color-mix(in_oklab,var(--candy-orange)_55%,black)]"
        >
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
