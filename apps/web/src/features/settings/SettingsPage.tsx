import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { LOCALES } from '@rok/shared';
import { Languages, LogIn, LogOut, RotateCcw } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { toast } from 'sonner';
import { PIECE_SETS_ART } from '@/boards/pieces';
import { BOARD_THEME_IDS, BOARD_THEMES, type BoardThemeId } from '@/boards/themes';
import { LegalLinks } from '@/features/legal/LegalPage';
import { ChesscomAccount } from '@/features/profile/ChesscomLink';
import { isDiscord } from '@/lib/discord';
import { isLanguageSetting, LOCALE_NAMES } from '@/lib/i18n/locale';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { useSession } from '@/stores/session';
import { PIECE_SETS, type PieceSet, useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Switch } from '@/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';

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
          <BoardLook />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel className="flex flex-col px-4 py-1">
            <SoundSetting />
            <PremoveSetting />
            <OtherGamesSetting />
            <AnimationSetting />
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

/** Auto, then each language by its own name. Placed first so someone who can't read the page still finds it. */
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
        className="grid grid-cols-3"
        aria-label={t`Language`}
      >
        <ToggleGroupItem value="auto" className="px-2">
          <Trans>Auto</Trans>
        </ToggleGroupItem>
        {LOCALES.map((locale) => (
          // `lang` keeps each name's capitals right (Türkçe in uppercase needs Turkish rules).
          <ToggleGroupItem key={locale} value={locale} lang={locale} className="px-2">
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

/** Picked tiles keep their panel color and get a lime ring, like the canvas settings screen. */
const LOOK_ITEM =
  'h-auto flex-col gap-2 p-2 data-[state=on]:border-primary data-[state=on]:bg-secondary data-[state=on]:text-secondary-foreground data-[state=on]:[--press-edge:var(--secondary-edge)]';

const PIECE_SET_LABELS: Record<PieceSet, MessageDescriptor> = { chessnut: msg`Chessnut`, classic: msg`Classic` };

function BoardLook() {
  const boardTheme = useSettings((s) => s.boardTheme);
  const pieceSet = useSettings((s) => s.pieceSet);
  const set = useSettings((s) => s.set);
  const { t } = useLingui();
  return (
    <>
      <Panel className="flex flex-col gap-3 p-4">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>Board</Trans>
        </h2>
        <ToggleGroup
          type="single"
          value={boardTheme}
          // Radix sends '' when the active item is clicked again; keep the current choice then.
          onValueChange={(value) => {
            if (!value) return;
            set({ boardTheme: value as BoardThemeId });
            track('setting', { key: 'boardTheme', value });
          }}
          className="grid grid-cols-3 sm:flex"
          aria-label={t`Board colors`}
        >
          {BOARD_THEME_IDS.map((id) => (
            <ToggleGroupItem key={id} value={id} className={LOOK_ITEM} title={t(BOARD_THEMES[id].blurb)}>
              <ThemeSwatch id={id} />
              {/* Theme names are names, like Chessnut: they stay English, so they keep English capitals. */}
              <span lang="en" className="text-xs">
                {BOARD_THEMES[id].label}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Panel>
      <Panel className="flex flex-col gap-3 p-4">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>Pieces</Trans>
        </h2>
        <ToggleGroup
          type="single"
          value={pieceSet}
          onValueChange={(value) => {
            if (!value) return;
            set({ pieceSet: value as PieceSet });
            track('setting', { key: 'pieceSet', value });
          }}
          className="grid grid-cols-2 sm:flex"
          aria-label={t`Pieces`}
        >
          {PIECE_SETS.map((id) => (
            <ToggleGroupItem key={id} value={id} className={LOOK_ITEM}>
              <span aria-hidden className="flex h-11 items-center gap-0.5 rounded-lg bg-[#f1ecff] px-1.5 [&>*]:size-9 [&_svg]:size-9">
                {PIECE_SETS_ART[id].wN?.()}
                {PIECE_SETS_ART[id].bQ?.()}
              </span>
              <span className="text-xs">{t(PIECE_SET_LABELS[id])}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Panel>
    </>
  );
}

function ThemeSwatch({ id }: { id: BoardThemeId }) {
  const { light, dark } = BOARD_THEMES[id];
  return (
    <span
      aria-hidden
      className="block size-[4.5rem] rounded-lg border-2 border-ink"
      // A 4x4 checkerboard: each 50% tile holds 2x2 squares.
      style={{ background: `repeating-conic-gradient(${dark} 0 25%, ${light} 0 50%) 0 0 / 50% 50%` }}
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
