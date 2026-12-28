import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { AchievementId, PieceSetId } from '@rok/shared';
import type { IllustrationName } from '@/assets/illustrations';

export interface AchievementInfo {
  title: MessageDescriptor;
  /** What to do to unlock it, also the hint on a locked cosmetic. */
  how: MessageDescriptor;
  illustration: IllustrationName;
}

export const ACHIEVEMENTS: Record<AchievementId, AchievementInfo> = {
  'first-game': { title: msg`First move`, how: msg`Finish any game, even against the bot`, illustration: 'chessPawn' },
  'first-win': { title: msg`First win`, how: msg`Win any game, even against the bot`, illustration: 'trophy' },
  'wins-10': { title: msg`On a roll`, how: msg`Win 10 games against people`, illustration: 'fire' },
  'wins-50': { title: msg`Unstoppable`, how: msg`Win 50 games against people`, illustration: 'partyPopper' },
  'modes-3': { title: msg`All-rounder`, how: msg`Win against people in 3 different modes`, illustration: 'sparkles' },
  'team-game': { title: msg`Team player`, how: msg`Play Bughouse or Hand and brain with a teammate`, illustration: 'handshake' },
  'chaos-survivor': { title: msg`Chaos survivor`, how: msg`Finish a Chaos game without losing`, illustration: 'dizzyFace' },
  'discord-friends': { title: msg`Game night`, how: msg`Play a game with a friend in Discord`, illustration: 'people' },
  'simul-host': { title: msg`One against many`, how: msg`Host a simul`, illustration: 'crossedSwords' },
  'school-unit': { title: msg`Good student`, how: msg`Finish a School unit`, illustration: 'books' },
  'school-done': { title: msg`Graduate`, how: msg`Finish every School unit`, illustration: 'brain' },
  'quest-win': { title: msg`Quest hero`, how: msg`Win a Daily quest`, illustration: 'calendar' },
  'quest-streak-3': { title: msg`Three in a row`, how: msg`Play the Daily quest 3 days in a row`, illustration: 'fourLeafClover' },
  'tournament-win': { title: msg`Champion`, how: msg`Win an Arena or Round robin`, illustration: 'crown' },
};

/**
 * Piece set names: words are translated, names (a plain string) stay English everywhere, like board names; show
 * those with lang="en" so Turkish capitals keep a plain I.
 */
export const PIECE_SET_NAMES: Record<PieceSetId, MessageDescriptor | string> = {
  chessnut: 'Chessnut',
  classic: msg`Classic`,
  gold: msg`Gold`,
  glow: msg`Glow`,
  toy: msg`Toy`,
  kiwen: 'Kiwen',
  firi: 'Firi',
  fantasy: msg`Fantasy`,
};
