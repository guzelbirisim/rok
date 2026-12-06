import { Trans, useLingui } from '@lingui/react/macro';
import type { CosmeticKind, EquippedCosmetics } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { PIECE_SETS_ART } from '@/boards/pieces';
import { BOARD_THEMES, squareLook } from '@/boards/themes';
import { ACHIEVEMENTS, PIECE_SET_NAMES } from '@/features/profile/achievementCatalog';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { Panel } from '@/ui/kit/Panel';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { type PickerItem, pickerItems } from './cosmetics';
import { useEquip } from './useEquip';

/** Picked tiles keep their panel color and get a lime ring, like the canvas settings screen. */
const LOOK_ITEM =
  'h-auto min-w-0 flex-col justify-start gap-1.5 p-2 data-[state=on]:border-primary data-[state=on]:bg-secondary data-[state=on]:text-secondary-foreground data-[state=on]:[--press-edge:var(--secondary-edge)] disabled:opacity-100';

/**
 * Board and piece pickers. Locked items show how to unlock them. Signed in, a pick is saved to the account
 * (the server refuses a locked one), so every device and every board shows it; opponents keep their own.
 */
export function CosmeticsPicker() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const mine = useQuery({ ...trpc.cosmetics.mine.queryOptions(), enabled: signedIn });
  const look: EquippedCosmetics = { pieces: useSettings((s) => s.pieceSet), board: useSettings((s) => s.boardTheme) };
  const equip = useEquip();
  const owned = signedIn ? (mine.data?.owned ?? null) : null;

  return (
    <>
      <LookPanel
        title={<Trans>Board</Trans>}
        label={t`Board colors`}
        kind="board"
        items={pickerItems('board', owned)}
        value={look.board}
        onPick={(id) => equip(id, 'board')}
        cols="grid-cols-3"
        render={(id) => (
          <>
            <ThemeSwatch id={id} />
            {/* Theme names are names, like Chessnut: they stay English, so they keep English capitals. */}
            <span lang="en" className="text-xs">
              {BOARD_THEMES[id].label}
            </span>
          </>
        )}
        blurb={(id) => t(BOARD_THEMES[id].blurb)}
      />
      <LookPanel
        title={<Trans>Pieces</Trans>}
        label={t`Pieces`}
        kind="pieces"
        items={pickerItems('pieces', owned)}
        value={look.pieces}
        onPick={(id) => equip(id, 'pieces')}
        // By the panel's width, not the window's: in the two-column settings page the panel is narrow on tablets.
        cols="grid-cols-2 @min-[26rem]:grid-cols-4"
        render={(id) => (
          <>
            <span aria-hidden className="flex h-11 items-center gap-0.5 rounded-lg bg-[#f1ecff] px-1.5 [&>*]:size-9 [&_svg]:size-9">
              {PIECE_SETS_ART[id].wN?.()}
              {PIECE_SETS_ART[id].bQ?.()}
            </span>
            {typeof PIECE_SET_NAMES[id] === 'string' ? (
              <span lang="en" className="text-xs">
                {PIECE_SET_NAMES[id]}
              </span>
            ) : (
              <span className="text-xs">{t(PIECE_SET_NAMES[id])}</span>
            )}
          </>
        )}
      />
      {!signedIn && (
        <p className="-mt-2 px-1 text-xs font-semibold text-muted-foreground">
          <Trans>Sign in to unlock more boards and pieces with achievements.</Trans>
        </p>
      )}
    </>
  );
}

function LookPanel<K extends CosmeticKind>({
  title,
  label,
  items,
  value,
  onPick,
  cols,
  render,
  blurb,
}: {
  title: ReactNode;
  label: string;
  kind: K;
  items: PickerItem<K>[];
  value: string;
  onPick: (id: PickerItem<K>['id']) => void;
  cols: string;
  render: (id: PickerItem<K>['id']) => ReactNode;
  blurb?: (id: PickerItem<K>['id']) => string;
}) {
  const { t } = useLingui();
  return (
    <Panel className="@container flex flex-col gap-3 p-4">
      <h2 className="arcade-label text-sm text-accent">{title}</h2>
      <ToggleGroup
        type="single"
        value={value}
        // Radix sends '' when the active item is clicked again; keep the current choice then.
        onValueChange={(next) => {
          const item = items.find((i) => i.id === next);
          if (item && !item.locked) onPick(item.id);
        }}
        className={cn('grid gap-y-3', cols)}
        aria-label={label}
      >
        {items.map((item) => (
          <ToggleGroupItem key={item.id} value={item.id} disabled={item.locked} className={LOOK_ITEM} title={blurb?.(item.id)}>
            <span className={cn('relative flex flex-col items-center gap-1.5', item.locked && 'opacity-55')}>{render(item.id)}</span>
            {item.locked && (
              <span className="flex items-start gap-1 text-left text-[11px] leading-tight font-semibold normal-case tracking-normal text-muted-foreground [&_svg]:size-3">
                <Lock className="mt-px shrink-0" aria-hidden />
                <span>{item.unlockBy ? t(ACHIEVEMENTS[item.unlockBy].how) : t`Locked`}</span>
              </span>
            )}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Panel>
  );
}

/** A 4x4 corner of the board, texture included. */
function ThemeSwatch({ id }: { id: keyof typeof BOARD_THEMES }) {
  const theme = BOARD_THEMES[id];
  return (
    <span aria-hidden className="grid size-[4.5rem] grid-cols-4 overflow-hidden rounded-lg border-2 border-ink">
      {SWATCH_SQUARES.map((dark, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed pattern of 16 squares.
        <span key={i} style={squareLook(theme, dark)} />
      ))}
    </span>
  );
}

const SWATCH_SQUARES = Array.from({ length: 16 }, (_, i) => (i + Math.floor(i / 4)) % 2 === 1);
