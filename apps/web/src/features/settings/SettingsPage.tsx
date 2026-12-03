import { LogIn, LogOut, RotateCcw } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { toast } from 'sonner';
import type { IllustrationName } from '@/assets/illustrations';
import { Board8 } from '@/boards/Board8';
import { PIECE_SETS_ART } from '@/boards/pieces';
import { BOARD_THEME_IDS, BOARD_THEMES, type BoardThemeId } from '@/boards/themes';
import { isDiscord } from '@/lib/discord';
import { playSound } from '@/lib/sound';
import { useSession } from '@/stores/session';
import { PIECE_SETS, type PieceSet, useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Illustration } from '@/ui/kit/Illustration';
import { InfoHint } from '@/ui/kit/InfoHint';
import { UserAvatar } from '@/ui/kit/UserAvatar';
import { Switch } from '@/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';

// A quiet middlegame so the theme preview shows a last move and some pieces.
const PREVIEW_FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const PREVIEW_LAST_MOVE = { from: 'g8', to: 'f6' };

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-5 pt-2">
      <ProfileHeader />
      <div className="grid gap-5 md:grid-cols-[1fr_minmax(0,18rem)]">
        <div className="flex flex-col gap-5">
          <Card className="gap-1 p-2">
            <SoundSetting />
            <AnimationSetting />
            <TipsSetting />
          </Card>
          <Card className="gap-1 p-2">
            <h2 className="px-3 pt-2 font-display text-lg font-semibold">Gameplay</h2>
            <PremoveSetting />
          </Card>
          <BoardThemeSetting />
        </div>
        <Card className="items-center self-start p-4">
          <Board8 fen={PREVIEW_FEN} lastMove={PREVIEW_LAST_MOVE} sounds={false} reserve={0} className="w-full max-w-72" />
        </Card>
      </div>
    </div>
  );
}

function ProfileHeader() {
  const { status, user, signIn, signOut } = useSession();
  if (status !== 'signedIn' || !user)
    return (
      <Card className="flex-row items-center gap-4">
        <Illustration name="key" className="size-14" />
        <div className="flex flex-1 flex-col">
          <h1 className="font-display text-2xl font-semibold">You're not signed in</h1>
          <p className="text-muted-foreground">Settings are saved on this device.</p>
        </div>
        <Button variant="discord" onClick={() => signIn()}>
          <LogIn /> Sign in
        </Button>
      </Card>
    );
  return (
    <Card className="flex-row flex-wrap items-center gap-4">
      <UserAvatar user={user} size="xl" />
      <div className="flex min-w-0 flex-1 basis-40 flex-col">
        <h1 className="truncate font-display text-3xl font-semibold">{user.name}</h1>
        <p className="text-muted-foreground">{isDiscord ? 'Signed in through Discord' : 'Signed in with Discord'}</p>
      </div>
      {!isDiscord && (
        <Button variant="secondary" onClick={signOut}>
          <LogOut /> Sign out
        </Button>
      )}
    </Card>
  );
}

function SwitchRow({
  illustration,
  title,
  hint,
  info,
  checked,
  onCheckedChange,
}: {
  illustration: IllustrationName;
  title: string;
  hint: string;
  /** A "?" next to the switch for beginners (kept outside the label so tapping it doesn't flip the switch). */
  info?: ReactNode;
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-4 rounded-2xl p-3 transition-colors hover:bg-white/4">
      <Illustration name={illustration} className="size-11" />
      <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col">
        <span className="arcade-label text-sm">{title}</span>
        <span className="text-sm text-muted-foreground">{hint}</span>
      </label>
      {info}
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function PremoveSetting() {
  const premoves = useSettings((s) => s.premoves);
  const set = useSettings((s) => s.set);
  return (
    <SwitchRow
      illustration="hourglass"
      title="Premoves"
      hint="Plan your next move while the other side is thinking"
      info={
        <InfoHint title="Premoves">
          While it's your opponent's turn, pick a piece and a square anyway. The move is played the instant your turn comes, if it's still
          allowed. Tap the piece again, tap elsewhere or press Escape to cancel it.
        </InfoHint>
      }
      checked={premoves}
      onCheckedChange={(on) => set({ premoves: on })}
    />
  );
}

function SoundSetting() {
  const sound = useSettings((s) => s.sound);
  const set = useSettings((s) => s.set);
  return (
    <SwitchRow
      illustration="speaker"
      title="Sounds"
      hint="Moves, captures and wins"
      checked={sound}
      onCheckedChange={(on) => {
        set({ sound: on });
        if (on) playSound('click');
      }}
    />
  );
}

function AnimationSetting() {
  const pieceAnimation = useSettings((s) => s.pieceAnimation);
  const set = useSettings((s) => s.set);
  return (
    <SwitchRow
      illustration="dash"
      title="Piece animations"
      hint="Slide pieces across the board"
      checked={pieceAnimation}
      onCheckedChange={(on) => set({ pieceAnimation: on })}
    />
  );
}

function TipsSetting() {
  const beginnerTips = useSettings((s) => s.beginnerTips);
  const set = useSettings((s) => s.set);
  const resetTips = useSettings((s) => s.resetTips);
  return (
    <>
      <SwitchRow
        illustration="raisedHand"
        title="Show tips for beginners"
        hint="How to play sheets and tips the first time you see something new. The ? buttons always stay."
        checked={beginnerTips}
        onCheckedChange={(on) => set({ beginnerTips: on })}
      />
      <div className="flex justify-end px-3 pb-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            resetTips();
            toast('Tips reset. You will see them again.');
          }}
        >
          <RotateCcw /> Reset tips
        </Button>
      </div>
    </>
  );
}

// Picked tiles keep their panel color and get a lime ring, like the canvas settings screen.
const LOOK_ITEM =
  'h-auto flex-col gap-2 p-2 data-[state=on]:border-primary data-[state=on]:bg-secondary data-[state=on]:text-secondary-foreground data-[state=on]:[--press-edge:var(--secondary-edge)]';

function BoardThemeSetting() {
  const boardTheme = useSettings((s) => s.boardTheme);
  const pieceSet = useSettings((s) => s.pieceSet);
  const set = useSettings((s) => s.set);
  return (
    <>
      <Card>
        <h2 className="arcade-label text-accent text-sm">Board</h2>
        <ToggleGroup
          type="single"
          value={boardTheme}
          // Radix sends '' when the active item is clicked again; keep the current choice then.
          onValueChange={(value) => {
            if (value) set({ boardTheme: value as BoardThemeId });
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
      </Card>
      <Card>
        <h2 className="arcade-label text-accent text-sm">Pieces</h2>
        <ToggleGroup
          type="single"
          value={pieceSet}
          onValueChange={(value) => {
            if (value) set({ pieceSet: value as PieceSet });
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
      </Card>
    </>
  );
}

const PIECE_SET_LABELS: Record<PieceSet, string> = { chessnut: 'Chessnut', classic: 'Classic' };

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
