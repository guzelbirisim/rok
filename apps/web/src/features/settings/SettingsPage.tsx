import { LogIn, LogOut, RotateCcw } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { toast } from 'sonner';
import { PIECE_SETS_ART } from '@/boards/pieces';
import { BOARD_THEME_IDS, BOARD_THEMES, type BoardThemeId } from '@/boards/themes';
import { LegalLinks } from '@/features/legal/LegalPage';
import { ChesscomAccount } from '@/features/profile/ChesscomLink';
import { isDiscord } from '@/lib/discord';
import { playSound } from '@/lib/sound';
import { track } from '@/lib/telemetry';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { PIECE_SETS, type PieceSet, useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit/InfoHint';
import { Panel } from '@/ui/kit/Panel';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Switch } from '@/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';

/** Settings: board and pieces on the left, switches and accounts on the right. */
export function SettingsPage() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return (
    <div className="flex flex-col gap-4 pt-1">
      <header className="flex flex-col">
        <span className="arcade-label text-sm text-accent">Make it yours</span>
        <h1 className="arcade-title text-3xl sm:text-4xl">Settings</h1>
      </header>
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <BoardLook />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel className="flex flex-col px-4 py-1">
            <SoundSetting />
            <PremoveSetting />
            <OtherGamesSetting />
            <AnimationSetting />
            <TipsSetting />
            <BotSetting title="DM me new quests" hint="The Rok bot sends you a Discord DM when a quest drops" />
            <BotSetting
              title="Post results in the channel"
              hint="Rok posts the daily recap by itself. Until then, tap Post recap on your quest result."
            />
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

function SwitchRow({
  title,
  hint,
  info,
  checked,
  disabled,
  onCheckedChange,
  children,
}: {
  title: string;
  hint: ReactNode;
  /** A "?" next to the title for beginners (kept outside the label so tapping it doesn't flip the switch). */
  info?: ReactNode;
  checked: boolean;
  disabled?: boolean;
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
            <label htmlFor={id} className={cn('cursor-pointer font-extrabold', disabled && 'cursor-default')}>
              {title}
            </label>
            {info}
          </span>
          <label htmlFor={id} className={cn('cursor-pointer text-xs font-semibold text-muted-foreground', disabled && 'cursor-default')}>
            {hint}
          </label>
        </div>
        <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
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
      title="Sounds"
      hint="Moves, captures, and the victory jingle"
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
  return (
    <SwitchRow
      title="Premoves"
      hint="Queue a move while the other side thinks"
      info={
        <InfoHint title="Premoves">
          While it's your opponent's turn, pick a piece and a square anyway. The move is played the instant your turn comes, if it's still
          allowed. Tap the piece again, tap elsewhere or press Escape to cancel it.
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
  return (
    <SwitchRow
      title="Show other games while I play"
      hint="Small boards of the room's other games beside yours"
      info={
        <InfoHint title="Other games">
          On big screens, the other games in your room show up small next to your board. Tap one to watch it big. Your game keeps going.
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
      title="Piece animations"
      hint="Pieces slide instead of jumping"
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
  return (
    <SwitchRow
      title="Tips for beginners"
      hint="Show guides the first time you try a mode. The ? buttons always stay."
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
          toast('Tips reset. You will see them again.');
        }}
      >
        <RotateCcw /> Reset tips
      </Button>
    </SwitchRow>
  );
}

/** Things the Rok bot does in Discord. An Activity can't message anyone by itself, so these stay off until a server admin sets the bot up. */
function BotSetting({ title, hint }: { title: string; hint: string }) {
  return (
    <SwitchRow
      title={title}
      hint={hint}
      info={
        <InfoHint title={title}>
          This needs the Rok bot in your Discord server. It stays off until a server admin adds the bot and turns it on.
        </InfoHint>
      }
      checked={false}
      disabled
      onCheckedChange={() => undefined}
    />
  );
}

/** Telemetry: anonymous counts and timings that help fix bugs and see what people play. */
function UsageDataSetting() {
  const usageData = useSettings((s) => s.usageData);
  const set = useSettings((s) => s.set);
  return (
    <SwitchRow
      title="Share anonymous usage data"
      hint="Helps us fix bugs and make Rok faster"
      info={
        <InfoHint title="Anonymous usage data">
          Things like which screens open, which modes get played, how games end, load times and errors. No names, no Discord ids, nothing
          you type, and nothing that ties it to you. Turn it off and this device sends none of it.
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

const PIECE_SET_LABELS: Record<PieceSet, string> = { chessnut: 'Chessnut', classic: 'Classic' };

function BoardLook() {
  const boardTheme = useSettings((s) => s.boardTheme);
  const pieceSet = useSettings((s) => s.pieceSet);
  const set = useSettings((s) => s.set);
  return (
    <>
      <Panel className="flex flex-col gap-3 p-4">
        <h2 className="arcade-label text-sm text-accent">Board</h2>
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
          aria-label="Board colors"
        >
          {BOARD_THEME_IDS.map((id) => (
            <ToggleGroupItem key={id} value={id} className={LOOK_ITEM} title={BOARD_THEMES[id].blurb}>
              <ThemeSwatch id={id} />
              <span className="text-xs">{BOARD_THEMES[id].label}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Panel>
      <Panel className="flex flex-col gap-3 p-4">
        <h2 className="arcade-label text-sm text-accent">Pieces</h2>
        <ToggleGroup
          type="single"
          value={pieceSet}
          onValueChange={(value) => {
            if (!value) return;
            set({ pieceSet: value as PieceSet });
            track('setting', { key: 'pieceSet', value });
          }}
          className="grid grid-cols-2 sm:flex"
          aria-label="Pieces"
        >
          {PIECE_SETS.map((id) => (
            <ToggleGroupItem key={id} value={id} className={LOOK_ITEM}>
              <span aria-hidden className="flex h-11 items-center gap-0.5 rounded-lg bg-[#f1ecff] px-1.5 [&>*]:size-9 [&_svg]:size-9">
                {PIECE_SETS_ART[id].wN?.()}
                {PIECE_SETS_ART[id].bQ?.()}
              </span>
              <span className="text-xs">{PIECE_SET_LABELS[id]}</span>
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
          <span className="arcade-label text-sm">Not signed in</span>
          <span className="text-xs font-semibold text-muted-foreground">Settings are saved on this device.</span>
        </div>
        <Button variant="discord" size="sm" onClick={() => signIn()}>
          <LogIn /> Sign in
        </Button>
      </Panel>
    );
  return (
    <Panel className="flex items-center gap-3 p-4">
      <UserAvatar user={user} size="sm" />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-extrabold">{user.name}</span>
        <span className="text-xs font-semibold text-muted-foreground">
          {isDiscord ? 'Signed in through Discord' : 'Signed in with Discord'}
        </span>
      </div>
      {!isDiscord && (
        <Button variant="secondary" size="sm" onClick={signOut}>
          <LogOut /> Sign out
        </Button>
      )}
    </Panel>
  );
}
