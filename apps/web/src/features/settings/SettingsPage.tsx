import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { READY_LOCALES } from '@rok/shared';
import { Languages, LogIn, LogOut, RotateCcw } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { toast } from 'sonner';
import { LegalLinks } from '@/features/legal/LegalPage';
import { ChesscomAccount } from '@/features/profile/ChesscomLink';
import { useClockPosition } from '@/features/session/clockPosition';
import { isDiscord } from '@/lib/discord';
import { isLanguageSetting, LOCALE_NAMES } from '@/lib/i18n/locale';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useSession } from '@/stores/session';
import { CLOCK_POSITIONS, type ClockPosition, EFFECT_LEVELS, type EffectLevel, useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Switch } from '@/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { CosmeticsPicker } from './CosmeticsPicker';

/** Settings: language and board look on the left, switches and accounts on the right. */
export function SettingsPage() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return (
    <div className="flex flex-col gap-4 pt-1">
      <header className="flex flex-col">
        <span className="arcade-label text-sm text-accent">
          <Trans>Make it yours</Trans>
        </span>
        <h1 className="arcade-title text-3xl sm:text-4xl">
          <Trans>Settings</Trans>
        </h1>
      </header>
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <LanguageSetting />
          <CosmeticsPicker />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel className="flex flex-col px-4 py-1">
            <SoundSetting />
            <PremoveSetting />
            <OtherGamesSetting />
            <ReactionsSetting />
            <ClockSetting />
            <AnimationSetting />
            <EffectsSetting />
            <TipsSetting />
            <UsageDataSetting />
          </Panel>
          {signedIn && <ChesscomAccount />}
          <AccountRow />
        </div>
      </div>
      <LegalLinks />
    </div>
  );
}

/**
 * Auto, then each ready language by its own name (`READY_LOCALES`; one that isn't translated yet stays
 * hidden). Placed first so someone who can't read the page still finds it.
 */
function LanguageSetting() {
  const language = useSettings((s) => s.language);
  const set = useSettings((s) => s.set);
  const { t } = useLingui();
  return (
    <Panel className="flex flex-col gap-3 p-4">
      <h2 className="arcade-label flex items-center gap-1.5 text-sm text-accent">
        <Languages aria-hidden className="size-4" />
        <Trans>Language</Trans>
      </h2>
      <ToggleGroup
        type="single"
        value={language}
        // Radix sends '' when the active item is clicked again; keep the current choice then.
        onValueChange={(value) => {
          if (!isLanguageSetting(value)) return;
          set({ language: value });
          track('setting', { key: 'language', value });
        }}
        // Auto and two languages fit one row on a phone; with more, long names (Português (Brasil)) need two columns there.
        className={`grid ${READY_LOCALES.length > 2 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-3'}`}
        aria-label={t`Language`}
      >
        <ToggleGroupItem value="auto" className="px-2">
          <Trans>Auto</Trans>
        </ToggleGroupItem>
        {READY_LOCALES.map((locale) => (
          // `lang` keeps each name's capitals right (Türkçe in uppercase needs Turkish rules).
          <ToggleGroupItem key={locale} value={locale} lang={locale} className="px-2 text-center">
            {LOCALE_NAMES[locale]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-xs font-semibold text-muted-foreground">
        <Trans>Auto uses your Discord or browser language.</Trans>
      </p>
    </Panel>
  );
}

function SwitchRow({
  title,
  hint,
  info,
  checked,
  onCheckedChange,
  children,
}: {
  title: ReactNode;
  hint: ReactNode;
  /** A "?" next to the title for beginners (kept outside the label so tapping it doesn't flip the switch). */
  info?: ReactNode;
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
  /** Extra content under the row, like "Reset tips". */
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 border-ink border-b-2 py-3 last:border-b-0">
      <div className="flex items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5">
            <label htmlFor={id} className="cursor-pointer font-extrabold">
              {title}
            </label>
            {info}
          </span>
          <label htmlFor={id} className="cursor-pointer text-xs font-semibold text-muted-foreground">
            {hint}
          </label>
        </div>
        <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
      </div>
      {children}
    </div>
  );
}

function SoundSetting() {
  const sound = useSettings((s) => s.sound);
  const set = useSettings((s) => s.set);
  return (
    <SwitchRow
      title={<Trans>Sounds</Trans>}
      hint={<Trans>Moves, captures, and the victory jingle</Trans>}
      checked={sound}
      onCheckedChange={(on) => {
        set({ sound: on });
        track('setting', { key: 'sound', value: on });
        if (on) playSound('click');
      }}
    />
  );
}

function PremoveSetting() {
  const premoves = useSettings((s) => s.premoves);
  const set = useSettings((s) => s.set);
  const { t } = useLingui();
  return (
    <SwitchRow
      title={<Trans>Premoves</Trans>}
      hint={<Trans>Queue a move while the other side thinks</Trans>}
      info={
        <InfoHint title={t`Premoves`}>
          <Trans>
            While it's your opponent's turn, pick a piece and a square anyway. The move is played the instant your turn comes, if it's still
            allowed. Tap the piece again, tap elsewhere or press Escape to cancel it.
          </Trans>
        </InfoHint>
      }
      checked={premoves}
      onCheckedChange={(on) => {
        set({ premoves: on });
        track('setting', { key: 'premoves', value: on });
      }}
    />
  );
}

function OtherGamesSetting() {
  const showOtherGames = useSettings((s) => s.showOtherGames);
  const set = useSettings((s) => s.set);
  const { t } = useLingui();
  return (
    <SwitchRow
      title={<Trans>Show other games while I play</Trans>}
      hint={<Trans>Small boards of the room's other games beside yours</Trans>}
      info={
        <InfoHint title={t`Other games`}>
          <Trans>
            On big screens, the other games in your room show up small next to your board. Tap one to watch it big. Your game keeps going.
          </Trans>
        </InfoHint>
      }
      checked={showOtherGames}
      onCheckedChange={(on) => {
        set({ showOtherGames: on });
        track('setting', { key: 'showOtherGames', value: on });
      }}
    />
  );
}

function ReactionsSetting() {
  const reactions = useSettings((s) => s.reactions);
  const set = useSettings((s) => s.set);
  return (
    <SwitchRow
      title={<Trans>Reactions</Trans>}
      hint={<Trans>Emojis players and watchers throw during a game</Trans>}
      checked={reactions}
      onCheckedChange={(on) => {
        set({ reactions: on });
        track('setting', { key: 'reactions', value: on });
      }}
    />
  );
}

function AnimationSetting() {
  const pieceAnimation = useSettings((s) => s.pieceAnimation);
  const set = useSettings((s) => s.set);
  return (
    <SwitchRow
      title={<Trans>Piece animations</Trans>}
      hint={<Trans>Pieces slide instead of jumping</Trans>}
      checked={pieceAnimation}
      onCheckedChange={(on) => {
        set({ pieceAnimation: on });
        track('setting', { key: 'pieceAnimation', value: on });
      }}
    />
  );
}

const EFFECT_LABELS: Record<EffectLevel, MessageDescriptor> = {
  big: msg({ message: 'Big', context: 'effects setting' }),
  small: msg({ message: 'Small', context: 'effects setting' }),
  off: msg({ message: 'Off', context: 'effects setting' }),
};

/** Capture blasts and the promotion arc: Big, Small or Off. Reduced motion keeps them still; sounds follow the Sounds switch. */
function EffectsSetting() {
  const effects = useSettings((s) => s.effects);
  const set = useSettings((s) => s.set);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const { t } = useLingui();
  return (
    <div className="flex flex-col gap-2 border-ink border-b-2 py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col">
        <span className="font-extrabold">
          <Trans>Effects</Trans>
        </span>
        <span className="text-xs font-semibold text-muted-foreground">
          {reduced ? (
            <Trans>Your device asks for less motion, so effects stay still. Their sounds still play.</Trans>
          ) : (
            <Trans>Blasts when a piece is taken, and a little flight when a pawn promotes</Trans>
          )}
        </span>
      </div>
      <ToggleGroup
        type="single"
        value={effects}
        // Radix sends '' when the active item is clicked again; keep the current choice then.
        onValueChange={(value) => {
          if (!(EFFECT_LEVELS as readonly string[]).includes(value)) return;
          set({ effects: value as EffectLevel });
          track('setting', { key: 'effects', value });
        }}
        className="grid grid-cols-3"
        aria-label={t`Effects`}
      >
        {EFFECT_LEVELS.map((level) => (
          <ToggleGroupItem key={level} value={level} className="px-2">
            {t(EFFECT_LABELS[level])}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

const CLOCK_LABELS: Record<ClockPosition, MessageDescriptor> = {
  board: msg`Next to the board`,
  panel: msg`Side panel`,
};

/** Where the game screen puts the clocks; until someone picks, the default (which may come from an experiment) applies. */
function ClockSetting() {
  const position = useClockPosition();
  const set = useSettings((s) => s.set);
  const { t } = useLingui();
  return (
    <div className="flex flex-col gap-2 border-ink border-b-2 py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col">
        <span className="font-extrabold">
          <Trans>Clock position</Trans>
        </span>
        <span className="text-xs font-semibold text-muted-foreground">
          <Trans>Slim clocks right above and below the board, or big player cards beside it on wide screens</Trans>
        </span>
      </div>
      <ToggleGroup
        type="single"
        value={position}
        // Radix sends '' when the active item is clicked again; keep the current choice then.
        onValueChange={(value) => {
          if (!(CLOCK_POSITIONS as readonly string[]).includes(value)) return;
          set({ clockPosition: value as ClockPosition });
          track('setting', { key: 'clockPosition', value });
        }}
        className="grid grid-cols-2"
        aria-label={t`Clock position`}
      >
        {CLOCK_POSITIONS.map((option) => (
          <ToggleGroupItem key={option} value={option} className="px-2">
            {t(CLOCK_LABELS[option])}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

function TipsSetting() {
  const beginnerTips = useSettings((s) => s.beginnerTips);
  const set = useSettings((s) => s.set);
  const resetTips = useSettings((s) => s.resetTips);
  const { t } = useLingui();
  return (
    <SwitchRow
      title={<Trans>Tips for beginners</Trans>}
      hint={<Trans>Show guides the first time you try a mode. The ? buttons always stay.</Trans>}
      checked={beginnerTips}
      onCheckedChange={(on) => {
        set({ beginnerTips: on });
        track('setting', { key: 'beginnerTips', value: on });
      }}
    >
      <Button
        variant="quiet"
        size="sm"
        className="self-start"
        onClick={() => {
          resetTips();
          track('setting', { key: 'resetTips', value: true });
          toast(t`Tips reset. You will see them again.`);
        }}
      >
        <RotateCcw /> <Trans>Reset tips</Trans>
      </Button>
    </SwitchRow>
  );
}

/** Telemetry: anonymous counts and timings that help fix bugs and see what people play. */
function UsageDataSetting() {
  const usageData = useSettings((s) => s.usageData);
  const set = useSettings((s) => s.set);
  const { t } = useLingui();
  return (
    <SwitchRow
      title={<Trans>Share anonymous usage data</Trans>}
      hint={<Trans>Helps us fix bugs and make Rok faster</Trans>}
      info={
        <InfoHint title={t`Anonymous usage data`}>
          <Trans>
            Things like which screens open, which modes get played, how games end, load times and errors. No names, no Discord ids, nothing
            you type, and nothing that ties it to you. Turn it off and this device sends none of it.
          </Trans>
        </InfoHint>
      }
      checked={usageData}
      // Made after the change, so turning it off sends nothing and turning it on is the first event.
      onCheckedChange={(on) => {
        set({ usageData: on });
        track('setting', { key: 'telemetry', value: on });
      }}
    />
  );
}

/** Who you're signed in as, and the way out (or in). Inside Discord you're always signed in through it. */
function AccountRow() {
  const { status, user, signIn, signOut } = useSession();
  if (status !== 'signedIn' || !user)
    return (
      <Panel className="flex items-center gap-3 p-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="arcade-label text-sm">
            <Trans>Not signed in</Trans>
          </span>
          <span className="text-xs font-semibold text-muted-foreground">
            <Trans>Settings are saved on this device.</Trans>
          </span>
        </div>
        <Button variant="discord" size="sm" onClick={() => signIn()}>
          <LogIn /> <Trans>Sign in</Trans>
        </Button>
      </Panel>
    );
  return (
    <Panel className="flex items-center gap-3 p-4">
      <UserAvatar user={user} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-extrabold">{user.name}</span>
        <span className="text-xs font-semibold text-muted-foreground">
          {isDiscord ? <Trans>Signed in through Discord</Trans> : <Trans>Signed in with Discord</Trans>}
        </span>
      </div>
      {!isDiscord && (
        <Button variant="secondary" size="sm" onClick={signOut}>
          <LogOut /> <Trans>Sign out</Trans>
        </Button>
      )}
    </Panel>
  );
}
