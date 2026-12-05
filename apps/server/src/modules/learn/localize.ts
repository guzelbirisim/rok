import { DEFAULT_LOCALE, type Lesson, type LessonStep, type Locale } from '@rok/shared';
import { i18nFor } from '../../i18n';

// Learn content (lessons, courses, traps, theory, exercises) is written in English with an i18n comment in
// front of every string a player reads, so extraction collects it into the `content` catalog. Services
// translate it on the way out with a `Translate` for the caller's language.
export type Translate = (text: string) => string;

const same: Translate = (text) => text;

/** Translates marked content into `locale`; English is the source text itself. */
export function translator(locale: Locale): Translate {
  if (locale === DEFAULT_LOCALE) return same;
  const catalog = i18nFor(locale);
  return (text) => catalog._(text);
}

/**
 * Builds a value once per language, on first use: content is static, so each language's copy is
 * translated a single time and then served from memory.
 */
export function perLocale<T>(build: (t: Translate, locale: Locale) => T): (locale: Locale) => T {
  const built = new Map<Locale, T>();
  return (locale) => {
    let value = built.get(locale);
    if (value === undefined) {
      value = build(translator(locale), locale);
      built.set(locale, value);
    }
    return value;
  };
}

export function localizeStep(step: LessonStep, t: Translate): LessonStep {
  switch (step.kind) {
    case 'explain':
    case 'collect':
      return { ...step, text: t(step.text) };
    case 'move':
      return {
        ...step,
        text: t(step.text),
        hint: t(step.hint),
        done: t(step.done),
        ...(step.wrong ? { wrong: Object.fromEntries(Object.entries(step.wrong).map(([uci, why]) => [uci, t(why)])) } : {}),
      };
    case 'choose':
      return { ...step, text: t(step.text), options: step.options.map((o) => ({ ...o, text: t(o.text), why: t(o.why) })) };
  }
}

export function localizeLesson(lesson: Lesson, t: Translate): Lesson {
  return { ...lesson, title: t(lesson.title), summary: t(lesson.summary), steps: lesson.steps.map((s) => localizeStep(s, t)) };
}
