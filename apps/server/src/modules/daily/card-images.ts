import type { I18n } from '@lingui/core';
import { renderAsync } from '@resvg/resvg-js';
import { replayMoves } from '@rok/rules';
import type { Color, TournamentFormat } from '@rok/shared';
import { boardSvg } from '../share/board-image';
import { PIECE_SVGS } from '../share/pieces';
import { AVATAR, C, type DrawText, FLAME_PATH, FONT_FILES, type Measure, measureIn, textIn } from './recap';
import { dayStartMs } from './schedule';

// The pictures on Rok's Discord posts: the launch card's latest game and the next-day summary's podium.
// Same look as the Daily quest recap (recap.ts): Bungee on the dark grid, lime titles with an ink shadow.

const WIDTH = 800;

function frame(height: number): string[] {
  const p = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">`,
    `<rect width="${WIDTH}" height="${height}" fill="${C.bg}"/>`,
  ];
  for (let x = 48; x < WIDTH; x += 48) p.push(`<rect x="${x}" y="0" width="1" height="${height}" fill="#ffffff" fill-opacity="0.04"/>`);
  for (let y = 48; y < height; y += 48) p.push(`<rect x="0" y="${y}" width="${WIDTH}" height="1" fill="#ffffff" fill-opacity="0.04"/>`);
  return p;
}

const badgeWidth = (m: Measure, label: string, size: number) => Math.min(348, m.width(label, size) + 24);

/** A rounded pill with the ink drop shadow; `x` is its left edge, or its right edge when `end`. */
function badge(text: DrawText, m: Measure, x: number, y: number, label: string, size: number, fill: string, end = false): string {
  const w = badgeWidth(m, label, size);
  const left = end ? x - w : x;
  return (
    `<rect x="${left}" y="${y + 3}" width="${w}" height="${size + 16}" rx="10" fill="${C.ink}"/>` +
    `<rect x="${left}" y="${y}" width="${w}" height="${size + 14}" rx="10" fill="${fill}" stroke="${C.ink}" stroke-width="2"/>` +
    text(left + w / 2, y + size + 5, size, C.ink, m.fit(label, size, w - 16), 'text-anchor="middle"')
  );
}

/** A panel with the ink drop shadow, as the recap's streak box. */
const panel = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y + 4}" width="${w}" height="${h}" rx="16" fill="${C.ink}"/>` +
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${C.panel}" stroke="${C.ink}" stroke-width="3"/>`;

async function png(svg: string): Promise<Buffer> {
  const image = await renderAsync(svg, {
    font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Bungee' },
    fitTo: { mode: 'original' },
  });
  return image.asPng();
}

// ---- the launch card's latest game -----------------------------------------------------------------

export const GAME_CARD_HEIGHT = 420;

/** A finished game on a standard board, with its text already in the card's language. */
export interface GameCardData {
  /** "Classic 3+2". */
  game: string;
  white: string;
  black: string;
  winner: Color | null;
  /** How it ended ("by checkmate"), if known. */
  how: string | null;
  initialFen: string;
  moves: readonly string[];
}

/**
 * SAN with Rok's piece art for the piece letter, right-aligned at `right`: Bungee has capitals only, so
 * "Bd5" and "bxc3" would read alike in letters.
 */
function figurine(text: DrawText, m: Measure, right: number, y: number, size: number, san: string, color: Color): string {
  const piece = /^[KQRBN]/.test(san) ? san[0] : null;
  const rest = piece ? san.slice(1) : san;
  const restWidth = m.width(rest, size);
  const iconWidth = piece ? size * 1.3 : 0;
  const x = right - restWidth - iconWidth;
  const icon = piece
    ? `<svg x="${x}" y="${y - size * 1.05}" width="${size * 1.25}" height="${size * 1.25}" viewBox="0 0 45 45">${PIECE_SVGS[(color === 'white' ? 'w' : 'b') + piece]}</svg>`
    : '';
  return icon + text(x + iconWidth, y, size, C.text, rest);
}

/** The final position, both players with their colors, how it ended, the move count and the last move. */
export function gameCardSvg(data: GameCardData, i18n: I18n): string {
  const text = textIn(i18n.locale);
  const m = measureIn(i18n.locale);
  const { fit } = m;
  const p = frame(GAME_CARD_HEIGHT);
  // The winner sits at the bottom, as they saw the board.
  const orientation: Color = data.winner === 'black' ? 'black' : 'white';
  p.push(
    `<rect x="24" y="22" width="368" height="372" rx="10" fill="${C.ink}"/>`,
    `<g transform="translate(28 26) scale(0.75)">${boardSvg({ initialFen: data.initialFen, moves: data.moves, orientation })}</g>`,
  );
  const x = 424;
  p.push(text(x, 58, 18, C.cyan, fit(i18n._('Latest game · {game}', { game: data.game }), 18, 348)));
  const sides: Color[] = orientation === 'white' ? ['black', 'white'] : ['white', 'black'];
  const wonLabel = i18n._('won');
  // The winner's name stops short of the "won" badge right-aligned at 772.
  const wonRoom = 772 - badgeWidth(m, wonLabel, 14) - 12 - (x + 36);
  sides.forEach((side, i) => {
    const y = 126 + i * 66;
    const won = data.winner === side;
    const name = side === 'white' ? data.white : data.black;
    p.push(
      `<rect x="${x}" y="${y - 22}" width="24" height="24" rx="6" fill="${side === 'white' ? '#ffffff' : '#1b1b1b'}" stroke="${side === 'white' ? C.ink : C.muted}" stroke-width="2"/>`,
      text(x + 36, y, 28, won ? C.lime : data.winner ? C.muted : C.text, fit(name, 28, won ? wonRoom : 312)),
    );
    if (won) p.push(badge(text, m, 772, y - 30, wonLabel, 14, C.lime, true));
  });
  p.push(`<rect x="${x}" y="236" width="348" height="1" fill="${C.dim}"/>`);
  const draw = i18n._('Draw');
  const result = data.winner ? data.how : data.how ? `${draw} · ${data.how}` : draw;
  if (result) p.push(badge(text, m, x, 262, result, 22, data.winner ? C.star : C.cyan));

  const { steps } = replayMoves(data.initialFen, data.moves);
  const last = steps.at(-1);
  if (last) {
    const moves = Math.ceil(steps.length / 2);
    p.push(
      text(x, 372, 16, C.muted, fit(i18n._('{moves, plural, one {# move} other {# moves}}', { moves }), 16, 200)),
      text(772, 334, 12, C.muted, fit(i18n._('Last move'), 12, 348), 'text-anchor="end"'),
      figurine(text, m, 772, 374, 24, last.san, last.side),
    );
  }
  p.push('</svg>');
  return p.join('');
}

export const gameCardPng = (data: GameCardData, i18n: I18n) => png(gameCardSvg(data, i18n));

// ---- the next-day summary's podium -----------------------------------------------------------------

export const PODIUM_HEIGHT = 418;

/** A day's podium with names looked up (no avatars: names and the first letter only). */
export interface PodiumCardData {
  /** Daily quest day number of the day it tells. */
  day: number;
  games: number;
  players: number;
  /** One to three places, best first; tied places share a rank. */
  places: { name: string; wins: number; rank: number }[];
  streak: { name: string; wins: number } | null;
  champion: { name: string; tournament: string; format: TournamentFormat } | null;
}

/** Places drawn second, first, third from the left. */
const SLOTS = [1, 0, 2] as const;
/** Block height and color by rank, so tied places stand level. */
const BLOCKS = [
  { height: 170, fill: C.lime },
  { height: 120, fill: C.cyan },
  { height: 90, fill: C.orange },
] as const;
const BLOCK_W = 160;
const BLOCK_GAP = 14;

export function podiumSvg(data: PodiumCardData, i18n: I18n): string {
  const text = textIn(i18n.locale);
  const { fit } = measureIn(i18n.locale);
  const p = frame(PODIUM_HEIGHT);
  const date = new Intl.DateTimeFormat(i18n.locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(dayStartMs(data.day));
  p.push(text(28, 46, 17, C.cyan, fit(i18n._('Rok · Yesterday · {date}', { date }), 17, 744, 0.5), 'letter-spacing="0.5"'));
  const title = fit(
    i18n._('{games, plural, one {# game} other {# games}} · {players, plural, one {# player} other {# players}}', {
      games: data.games,
      players: data.players,
    }),
    32,
    744,
  );
  p.push(text(30, 95, 32, C.ink, title), text(28, 92, 32, C.lime, title));

  const side = data.streak || data.champion;
  const shown = SLOTS.filter((i) => data.places[i]);
  // Centered in the room the side column leaves.
  const room = side ? 520 : WIDTH - 56;
  const left = 28 + (room - (shown.length * BLOCK_W + (shown.length - 1) * BLOCK_GAP)) / 2;
  const base = 392;
  shown.forEach((index, slot) => {
    const place = data.places[index];
    if (!place) return;
    const { height, fill } = BLOCKS[place.rank - 1] ?? BLOCKS[2];
    const x = left + slot * (BLOCK_W + BLOCK_GAP);
    const mid = x + BLOCK_W / 2;
    const top = base - height;
    p.push(
      `<rect x="${x}" y="${top + 4}" width="${BLOCK_W}" height="${height}" rx="12" fill="${C.ink}"/>`,
      `<rect x="${x}" y="${top}" width="${BLOCK_W}" height="${height}" rx="12" fill="${fill}" stroke="${C.ink}" stroke-width="3"/>`,
      text(mid, top + 52, 40, C.ink, String(place.rank), 'text-anchor="middle"'),
      text(mid, top + 78, 15, C.ink, i18n._('{wins, plural, one {# win} other {# wins}}', { wins: place.wins }), 'text-anchor="middle"'),
      `<rect x="${mid - 23}" y="${top - 80}" width="46" height="46" rx="12" fill="${AVATAR[index]}" stroke="${C.ink}" stroke-width="3"/>`,
      text(mid, top - 46, 24, C.ink, place.name[0] ?? '?', 'text-anchor="middle"'),
      text(mid, top - 14, 18, C.text, fit(place.name, 18, BLOCK_W), 'text-anchor="middle"'),
    );
  });

  if (side) {
    const x = 572;
    const w = 200;
    let y = 168;
    if (data.streak) {
      p.push(
        panel(x, y, w, 98),
        `<path d="${FLAME_PATH}" transform="translate(${x + 14} ${y + 12}) scale(1.5)" fill="${C.orange}" stroke="${C.ink}" stroke-width="1.4"/>`,
        text(x + 58, y + 46, 30, C.orange, String(data.streak.wins)),
        text(x + 14, y + 70, 11, C.muted, fit(i18n._('in a row'), 11, w - 28)),
        text(x + 14, y + 88, 14, C.text, fit(data.streak.name, 14, w - 28)),
      );
      y += 122;
    }
    if (data.champion) {
      const { format } = data.champion;
      p.push(
        panel(x, y, w, 94),
        text(x + 14, y + 28, 11, C.star, fit(format === 'arena' ? i18n._('Arena champion') : i18n._('Round robin champion'), 11, w - 28)),
        text(x + 14, y + 56, 16, C.text, fit(data.champion.name, 16, w - 28)),
        text(x + 14, y + 80, 11, C.muted, fit(data.champion.tournament, 11, w - 28)),
      );
    }
  }
  p.push('</svg>');
  return p.join('');
}

export const podiumPng = (data: PodiumCardData, i18n: I18n) => png(podiumSvg(data, i18n));
