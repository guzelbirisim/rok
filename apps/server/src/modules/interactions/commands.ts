import type { I18n } from '@lingui/core';
import { DEFAULT_LOCALE, matchLocale } from '@rok/shared';
import { i18nFor } from '../../i18n';
import type { DailyQuestStatus } from '../daily/service';
import { bold } from './feed';

// Rok's Discord commands, the one list `scripts/discord-commands.ts` syncs to Discord and the
// interactions route answers. Names stay English; descriptions are translated from the server catalogs.

export const COMMAND_TYPE = { CHAT_INPUT: 1, PRIMARY_ENTRY_POINT: 4 } as const;
/** The entry point's handler: Discord sends launches to Rok's interactions endpoint, so Rok posts its own follow-ups. */
export const APP_HANDLER = 1;
/** Server installs (0) and user installs (1). */
const INTEGRATION_TYPES = [0, 1];
/** Servers (0), DMs with the app (1), and DMs and group DMs between people (2). */
const CONTEXTS = [0, 1, 2];
/** Discord's languages Rok translates descriptions into (es-ES and es-419 both read Spanish). */
export const DISCORD_LOCALES = ['tr', 'es-ES', 'es-419', 'pt-BR', 'de', 'fr', 'ru'] as const;
/** Discord's longest command description. */
export const MAX_DESCRIPTION = 100;

export const COMMANDS = [
  {
    name: 'rok',
    type: COMMAND_TYPE.PRIMARY_ENTRY_POINT,
    description: /*i18n*/ 'Play chess with your friends: Classic, Chaos, 4 Player Chess and more',
  },
  { name: 'quest', type: COMMAND_TYPE.CHAT_INPUT, description: /*i18n*/ "Play today's Daily quest" },
  { name: 'status', type: COMMAND_TYPE.CHAT_INPUT, description: /*i18n*/ "See your progress in today's Daily quest" },
  { name: 'share', type: COMMAND_TYPE.CHAT_INPUT, description: /*i18n*/ 'Share your Daily quest result in this chat' },
  {
    name: 'arena-results',
    type: COMMAND_TYPE.CHAT_INPUT,
    description: /*i18n*/ "Post each Open Arena's results in this channel, or stop",
    // Rok's bot writes these posts, so only servers that added Rok have it, and only their managers.
    serverManagers: true,
  },
] as const;
/** Discord's "Manage Server" permission. */
const MANAGE_GUILD = '32';

/** Where /quest and Play now! buttons open the Activity. */
export const DAILY_PATH = '/daily';

/** A command as Discord's application commands API takes it. */
export interface CommandPayload {
  name: string;
  /** Always empty: the names stay English everywhere. */
  name_localizations: Record<string, string>;
  type: number;
  description: string;
  description_localizations: Record<string, string>;
  integration_types: number[];
  contexts: number[];
  /** Who sees it, as a permission bit field; null: everyone. Server admins can change it. */
  default_member_permissions: string | null;
  /** Entry point only. */
  handler?: number;
}

/** Every command for Discord, descriptions in each Discord language Rok has a translation for. */
export function commandPayloads(): CommandPayload[] {
  return COMMANDS.map((command) => {
    const { name, type, description } = command;
    const managers = 'serverManagers' in command;
    const description_localizations: Record<string, string> = {};
    for (const discordLocale of DISCORD_LOCALES) {
      const i18n = i18nFor(matchLocale(discordLocale) ?? DEFAULT_LOCALE);
      const text = i18n._(description);
      // Not translated yet: Discord shows the English one.
      if (text !== description) description_localizations[discordLocale] = text;
    }
    const payload: CommandPayload = {
      name,
      name_localizations: {},
      type,
      description,
      description_localizations,
      integration_types: managers ? [0] : INTEGRATION_TYPES,
      contexts: managers ? [0] : CONTEXTS,
      default_member_permissions: managers ? MANAGE_GUILD : null,
    };
    if (type === COMMAND_TYPE.PRIMARY_ENTRY_POINT) payload.handler = APP_HANDLER;
    return payload;
  });
}

const starsOf = (stars: number) => (stars > 0 ? ` ${'⭐'.repeat(stars)}` : '');

/** /status: your quest today, your streak and how the chat is doing; only you see it. */
export function statusContent(i18n: I18n, quest: DailyQuestStatus, scope: 'server' | 'chat'): string {
  const { attempt, streak, community } = quest;
  const stars = attempt?.status === 'won' ? starsOf(attempt.stars) : '';
  const lines = [`📅 ${statusLine(i18n, quest)}${stars}`];
  if (streak > 0) lines.push(i18n._('{days} day streak 🔥', { days: streak }));
  if (community.played > 0) {
    const counts = { played: community.played, cleared: community.cleared };
    const here =
      scope === 'server'
        ? i18n._(
            'In this server today: {played, plural, one {# played} other {# played}}, {cleared, plural, one {# cleared it} other {# cleared it}}',
            counts,
          )
        : i18n._(
            'In this chat today: {played, plural, one {# played} other {# played}}, {cleared, plural, one {# cleared it} other {# cleared it}}',
            counts,
          );
    lines.push(`-# ${here}`);
  }
  return lines.join('\n');
}

function statusLine(i18n: I18n, { number, attempt }: DailyQuestStatus): string {
  if (!attempt) return i18n._("You haven't played Daily quest #{number} yet.", { number });
  const values = { number, moves: attempt.playerMoves };
  if (attempt.status === 'won') {
    return i18n._('Daily quest #{number}: you cleared it in {moves, plural, one {# move} other {# moves}}!', values);
  }
  if (attempt.status === 'failed') {
    return i18n._('Daily quest #{number}: not cleared this time, after {moves, plural, one {# move} other {# moves}}.', values);
  }
  return i18n._("Daily quest #{number}: you're still playing, {moves, plural, one {# move} other {# moves}} so far.", values);
}

/** /share: a finished quest's result for the whole chat, in the look of Rok's Daily quest cards. */
export function shareContent(i18n: I18n, name: string, { number, attempt, streak }: DailyQuestStatus): string {
  const values = { name: bold(name), number, moves: attempt?.playerMoves ?? 0 };
  const line =
    attempt?.status === 'won'
      ? `${i18n._('{name} cleared Daily quest #{number} in {moves, plural, one {# move} other {# moves}}', values)}${starsOf(attempt.stars)}`
      : i18n._("{name} played Daily quest #{number} but didn't clear it ({moves, plural, one {# move} other {# moves}})", values);
  const lines = [`📅 ${line}`];
  if (streak > 0) lines.push(`-# ${i18n._('{days} day streak 🔥', { days: streak })}`);
  return lines.join('\n');
}

/** /share before today's quest is done: a nudge only you see. */
export function shareNudge(i18n: I18n, { number, attempt }: DailyQuestStatus): string {
  return attempt
    ? i18n._('Finish Daily quest #{number} first, then share your result.', { number })
    : i18n._('Play Daily quest #{number} first, then share your result.', { number });
}
