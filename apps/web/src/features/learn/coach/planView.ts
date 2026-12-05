import type { I18n } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { type PlanItemView, PUZZLE_THEME_NAMES } from '@rok/shared';
import { levelName } from '@/lib/engine/levels';
import { lessonHref, skillHref } from '../home/links';

/** Bar color by score, as on canvas 05: pink under 40, orange under 55, yellow under 70, lime above. */
export function barTint(score: number): 'danger' | 'orange' | 'star' | 'primary' {
  if (score < 40) return 'danger';
  if (score < 55) return 'orange';
  if (score < 70) return 'star';
  return 'primary';
}

export interface ItemLook {
  title: string;
  sub: string;
  href: string;
  cta: string;
}

/** Title, subtitle, link and button word for one plan item, in `i18n`'s language. Item titles come translated. */
export function itemLook(item: PlanItemView, i18n: I18n): ItemLook {
  const open = i18n._(msg`Open`);
  const minutes = 'minutes' in item ? item.minutes : 0;
  switch (item.kind) {
    case 'puzzles': {
      const theme = i18n._(PUZZLE_THEME_NAMES[item.theme]);
      const { count, progress } = item;
      const puzzles = item.own
        ? i18n._(msg`${plural(count, { one: '# puzzle', other: '# puzzles' })} · from your own games`)
        : i18n._(msg`${plural(count, { one: '# puzzle', other: '# puzzles' })}`);
      const left = progress > 0 && !item.done ? ` · ${i18n._(msg`${progress} of ${count} done`)}` : '';
      return {
        title: i18n._(msg`${theme} puzzles`),
        sub: `${puzzles}${left}`,
        href: `/learn/puzzles?theme=${item.theme}`,
        cta: i18n._(msg`Start`),
      };
    }
    case 'lesson': {
      const { title } = item;
      return {
        title: i18n._(msg`Lesson: ${title}`),
        sub: i18n._(msg`Chess school · ${plural(minutes, { one: '# minute', other: '# minutes' })}`),
        href: lessonHref(item.unit, item.lesson),
        cta: open,
      };
    }
    case 'skill': {
      const { title, level } = item;
      return {
        title: i18n._(msg`${title}, level ${level}`),
        sub: i18n._(msg`Advanced training · ${plural(minutes, { one: '# minute', other: '# minutes' })}`),
        href: skillHref(item.skill, item.level),
        cta: open,
      };
    }
    case 'drill': {
      const { title } = item;
      return {
        title: i18n._(msg`Drill: ${title}`),
        sub: i18n._(msg`Endgame drill · ${plural(minutes, { one: '# minute', other: '# minutes' })}`),
        href: `/learn/drills/${item.drill}`,
        cta: open,
      };
    }
    case 'course': {
      const { title } = item;
      return {
        title: i18n._(msg`Opening: ${title}`),
        sub: i18n._(msg`Opening trainer · ${plural(minutes, { one: '# minute', other: '# minutes' })}`),
        href: `/learn/openings/${item.course}`,
        cta: open,
      };
    }
    case 'training': {
      const bot = i18n._(levelName(item.level));
      return {
        title: i18n._(msg`Training game`),
        sub: i18n._(msg`vs ${bot} bot, coach on`),
        href: `/learn/training?level=${item.level}&plan=true`,
        cta: i18n._(msg`Play`),
      };
    }
  }
}
