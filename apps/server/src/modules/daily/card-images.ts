import type { I18n } from '@lingui/core';
import { renderAsync } from '@resvg/resvg-js';
import type { TournamentFormat } from '@rok/shared';
import { AVATAR, C, FLAME_PATH, FONT_FILES, measureIn, textIn } from './recap';
import { dayStartMs } from './schedule';

// The daily report's podium picture.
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
