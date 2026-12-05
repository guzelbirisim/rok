import type { I18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { GameRecord, PlayerInfo, TimeControl } from '@rok/shared';

// Game summaries as players read them, in the page language. `@rok/shared` keeps English versions for
// PGN headers and link previews, where the reader's language is unknown.

/** A player's name; the computer gets its level. */
function playerLabel(i18n: I18n, p: PlayerInfo): string {
  if (p.kind === 'user') return p.user.name;
  if (p.kind === 'ai') {
    const level = p.level;
    return i18n._(msg`Computer (level ${level})`);
  }
  return p.name;
}

type ResultFields = Pick<GameRecord, 'white' | 'black' | 'result' | 'termination'>;

function winText(i18n: I18n, name: string, termination: GameRecord['termination']): string {
  switch (termination) {
    case 'checkmate':
      return i18n._(msg`${name} won by checkmate`);
    case 'resign':
      return i18n._(msg`${name} won by resignation`);
    case 'timeout':
      return i18n._(msg`${name} won on time`);
    case 'abandoned':
      return i18n._(msg`${name} won by abandonment`);
    default:
      return i18n._(msg`${name} won`);
  }
}

function drawText(i18n: I18n, termination: GameRecord['termination']): string {
  switch (termination) {
    case 'agreement':
      return i18n._(msg`Draw by agreement`);
    case 'stalemate':
      return i18n._(msg`Draw by stalemate`);
    case 'insufficient':
      return i18n._(msg`Draw by insufficient material`);
    case 'threefold':
      return i18n._(msg`Draw by repetition`);
    case 'fifty-move':
      return i18n._(msg`Draw by the 50-move rule`);
    case 'timeout':
      return i18n._(msg`Draw on time`);
    default:
      return i18n._(msg({ message: 'Draw', context: 'game result' }));
  }
}

/** "alice won by checkmate", "Draw by stalemate", "Aborted". */
export function resultLine(i18n: I18n, game: ResultFields): string {
  switch (game.result) {
    case '1-0':
      return winText(i18n, playerLabel(i18n, game.white), game.termination);
    case '0-1':
      return winText(i18n, playerLabel(i18n, game.black), game.termination);
    case '1/2-1/2':
      return drawText(i18n, game.termination);
    case null:
      return i18n._(msg`Aborted`);
  }
}

/** "alice vs bob" */
export function gameTitleLine(i18n: I18n, game: Pick<GameRecord, 'white' | 'black'>): string {
  const white = playerLabel(i18n, game.white);
  const black = playerLabel(i18n, game.black);
  return i18n._(msg`${white} vs ${black}`);
}

/** "5+3", "10 min", "30s", "Untimed". */
export function timeControlLabel(i18n: I18n, tc: TimeControl | null): string {
  if (!tc) return i18n._(msg`Untimed`);
  const minutes = tc.initialMs / 60_000;
  const seconds = tc.initialMs / 1000;
  if (tc.incrementMs) return `${minutes >= 1 ? minutes : i18n._(msg`${seconds}s`)}+${tc.incrementMs / 1000}`;
  return minutes >= 1 ? i18n._(msg`${minutes} min`) : i18n._(msg`${seconds}s`);
}
