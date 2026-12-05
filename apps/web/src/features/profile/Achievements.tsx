import { Trans, useLingui } from '@lingui/react/macro';
import { type AchievementView, type RewardItem, rewardsOf } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Check, Gift, Lock } from 'lucide-react';
import { BOARD_THEMES } from '@/boards/themes';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { cn } from '@/lib/utils';
import { Illustration } from '@/ui/kit/Illustration';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Skeleton } from '@/ui/skeleton';
import { STICKER_PACK_NAMES } from '../reactions/emotes';
import { ACHIEVEMENTS, PIECE_SET_NAMES } from './achievementCatalog';

/** Your achievements on the You page: unlocked first, then the rest with how far along you are. */
export function Achievements() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const list = useQuery(trpc.achievements.list.queryOptions());

  if (list.isError) return <LoadError error={list.error} notFoundTitle={t`Achievements`} onRetry={() => void list.refetch()} />;
  const items = list.data ?? [];
  const done = items.filter((a) => a.unlockedAt !== null).length;
  const total = items.length;
  // Unlocked ones first (newest on top), then locked ones in catalog order.
  const sorted = [...items].sort((a, b) => (b.unlockedAt ?? -1) - (a.unlockedAt ?? -1));

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="arcade-label text-sm text-accent">
          <Trans>Achievements</Trans>
        </h2>
        {list.data && (
          <span className="text-xs font-semibold text-muted-foreground">
            <Trans>
              {done} of {total}
            </Trans>
          </span>
        )}
      </div>
      {list.isPending ? (
        <Skeleton className="h-48 rounded-[18px]" />
      ) : (
        <ul className="grid gap-3 min-[560px]:grid-cols-2 lg:grid-cols-3">
          {sorted.map((a) => (
            <AchievementTile key={a.id} achievement={a} />
          ))}
        </ul>
      )}
    </section>
  );
}

function AchievementTile({ achievement }: { achievement: AchievementView }) {
  const { t, i18n } = useLingui();
  const info = ACHIEVEMENTS[achievement.id];
  const unlocked = achievement.unlockedAt !== null;
  const rewards = rewardsOf(achievement.id);
  const title = t(info.title);
  const progress = achievement.progress;
  const goal = achievement.goal;
  return (
    <li>
      <Panel className={cn('flex h-full items-start gap-3 p-3', unlocked && 'border-star')}>
        <Illustration name={info.illustration} className={cn('size-11 shrink-0', !unlocked && 'opacity-40 grayscale')} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-1.5 font-extrabold leading-tight">
            {title}
            {unlocked ? (
              <Check className="size-4 shrink-0 text-primary" aria-label={t`Unlocked`} />
            ) : (
              <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label={t`Locked`} />
            )}
          </span>
          <span className="text-xs font-semibold text-muted-foreground">{t(info.how)}</span>
          {!unlocked && goal > 1 && (
            <Meter value={progress} max={goal} size="sm" tint="star" label={t`${progress} of ${goal}`} className="mt-1" />
          )}
          {unlocked && achievement.unlockedAt !== null && (
            <span className="text-[11px] font-semibold text-muted-foreground">
              {i18n.date(new Date(achievement.unlockedAt), { dateStyle: 'medium' })}
            </span>
          )}
          {rewards.map((reward) => (
            <RewardLine key={reward.id} reward={reward} unlocked={unlocked} />
          ))}
        </div>
      </Panel>
    </li>
  );
}

function RewardLine({ reward, unlocked }: { reward: RewardItem; unlocked: boolean }) {
  const { name, lang } = useCosmeticName(reward);
  if (reward.kind === 'stickers') {
    // Sticker packs have nothing to equip: every owned pack shows in a game's reaction picker.
    return (
      <span className="mt-1 flex items-center gap-1.5 text-xs font-bold text-star">
        <Gift className="size-3.5 shrink-0" aria-hidden />
        <span>{unlocked ? <Trans>{name} are yours</Trans> : <Trans>Unlocks {name}</Trans>}</span>
      </span>
    );
  }
  return (
    <span className="mt-1 flex items-center gap-1.5 text-xs font-bold text-star">
      <Gift className="size-3.5 shrink-0" aria-hidden />
      {unlocked ? (
        <Link to="/settings" className="underline underline-offset-2">
          {reward.kind === 'pieces' ? (
            <Trans>
              <span lang={lang}>{name}</span> pieces are yours
            </Trans>
          ) : (
            <Trans>
              <span lang={lang}>{name}</span> board is yours
            </Trans>
          )}
        </Link>
      ) : (
        // One flex item, so the sentence wraps as text instead of splitting around the name.
        <span>
          {reward.kind === 'pieces' ? (
            <Trans>
              Unlocks <span lang={lang}>{name}</span> pieces
            </Trans>
          ) : (
            <Trans>
              Unlocks the <span lang={lang}>{name}</span> board
            </Trans>
          )}
        </span>
      )}
    </span>
  );
}

/**
 * A cosmetic's name and its language: board names and named sets stay English (`lang` 'en', so Turkish capitals keep
 * a plain I), translated set and sticker pack names follow the page. Put it in sentences as <span lang={lang}>{name}</span>.
 */
export function useCosmeticName(item: RewardItem): { name: string; lang: 'en' | undefined } {
  const { t } = useLingui();
  if (item.kind === 'board') return { name: BOARD_THEMES[item.id].label, lang: 'en' };
  if (item.kind === 'stickers') return { name: t(STICKER_PACK_NAMES[item.id]), lang: undefined };
  const name = PIECE_SET_NAMES[item.id];
  return typeof name === 'string' ? { name, lang: 'en' } : { name: t(name), lang: undefined };
}
