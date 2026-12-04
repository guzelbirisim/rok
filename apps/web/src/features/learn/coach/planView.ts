import { aiLevel } from '@rok/rules';
import { type PlanItemView, PUZZLE_THEME_NAMES } from '@rok/shared';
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
  cta: 'Start' | 'Open' | 'Play';
}

const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

/** Title, subtitle, link and button word for one plan item. */
export function itemLook(item: PlanItemView): ItemLook {
  switch (item.kind) {
    case 'puzzles': {
      const left = item.progress > 0 && !item.done ? ` · ${item.progress} of ${item.count} done` : '';
      return {
        title: `${PUZZLE_THEME_NAMES[item.theme]} puzzles`,
        sub: `${item.count} puzzles${item.own ? ' · from your own games' : ''}${left}`,
        href: `/learn/puzzles?theme=${item.theme}`,
        cta: 'Start',
      };
    }
    case 'lesson':
      return {
        title: `Lesson: ${item.title}`,
        sub: `Chess school · ${minutes(item.minutes)}`,
        href: lessonHref(item.unit, item.lesson),
        cta: 'Open',
      };
    case 'skill':
      return {
        title: `${item.title}, level ${item.level}`,
        sub: `Advanced training · ${minutes(item.minutes)}`,
        href: skillHref(item.skill, item.level),
        cta: 'Open',
      };
    case 'drill':
      return {
        title: `Drill: ${item.title}`,
        sub: `Endgame drill · ${minutes(item.minutes)}`,
        href: `/learn/drills/${item.drill}`,
        cta: 'Open',
      };
    case 'course':
      return {
        title: `Opening: ${item.title}`,
        sub: `Opening trainer · ${minutes(item.minutes)}`,
        href: `/learn/openings/${item.course}`,
        cta: 'Open',
      };
    case 'training':
      return {
        title: 'Training game',
        sub: `vs ${aiLevel(item.level).name} bot, coach on`,
        href: `/learn/training?level=${item.level}&plan=true`,
        cta: 'Play',
      };
  }
}
