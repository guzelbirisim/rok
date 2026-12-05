import { createHmac, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { I18n } from '@lingui/core';
import { renderAsync } from '@resvg/resvg-js';
import type { DailyServerStreak, DailyStatus, Locale, MoveQuality, QuestStars } from '@rok/shared';
import { i18nFor } from '../../i18n';

export const RECAP_WIDTH = 800;
export const RECAP_HEIGHT = 418;
/** Rows that fit under the title. */
export const RECAP_ROWS = 5;

/** What the channel recap shows; only built for viewers who may see that day's results. */
export interface RecapData {
  number: number;
  /** Whose results: a server's, a DM's chat, or everyone's. */
  scope: 'server' | 'chat' | 'everyone';
  /** Finished players best first, then people still playing (earliest start first). */
  rows: {
    /** Place on the board; null while still playing. */
    rank: number | null;
    name: string;
    status: DailyStatus;
    stars: QuestStars;
    /** Moves played so far, shown as tiles (never the moves themselves). */
    playerMoves: number;
    quality: MoveQuality[] | null;
  }[];
  serverStreak: DailyServerStreak | null;
  /** Players in scope that didn't fit in the rows. */
  more: number;
}

// ---- signing: the image route is a plain GET (an <img> can't send the session token) -------------

/** A key used only for recap URLs, derived from the session secret. */
export function recapKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('daily-recap').digest();
}

/** Signs exactly what the image reveals: the day and the scope ('global' or a guild id). */
export function signRecap(key: Buffer, number: number, scope: string): string {
  return createHmac('sha256', key).update(`${number}:${scope}`).digest('base64url');
}

export function verifyRecap(key: Buffer, number: number, scope: string, sig: string): boolean {
  const expected = Buffer.from(signRecap(key, number, scope));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// ---- fonts -----------------------------------------------------------------------------------------

// resvg reads TrueType files (not WOFF), and the server can't use the web's font packages, so the
// module keeps Bungee as TTF (unwrapped from Fontsource's WOFF; OFL, see fonts/OFL.txt).
export const FONT_FILES = ['bungee-latin.ttf', 'bungee-latin-ext.ttf'].map((f) => fileURLToPath(new URL(`./fonts/${f}`, import.meta.url)));

// ---- drawing (shared with the Discord card pictures in card-images.ts) ------------------------------

export const C = {
  bg: '#160c31',
  panel: '#24154d',
  well: '#1d1142',
  ink: '#0b0520',
  text: '#ffffff',
  muted: '#b9add9',
  lime: '#b8ff3c',
  cyan: '#3ce0ff',
  star: '#ffe14d',
  orange: '#ff7a1a',
  red: '#ff3b6b',
  pink: '#ff4fd8',
  dim: '#3a2a6e',
};
export const AVATAR = [C.lime, C.cyan, C.star, C.orange, C.pink];
const TILE: Record<'good' | 'inaccuracy' | 'mistake' | 'blunder', string> = {
  good: C.lime,
  inaccuracy: C.star,
  mistake: C.orange,
  blunder: C.red,
};
const STAR_PATH = 'M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z';
export const FLAME_PATH = 'M12 2c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A function that draws Bungee text in this language; see `textIn`. */
export type DrawText = (x: number, y: number, size: number, fill: string, body: string, extra?: string) => string;

/**
 * Draws Bungee text uppercased by the language's own rules. Bungee has capitals only and draws "i" as
 * "I", so Turkish "Klasik" must become "KLASİK" before it reaches the font.
 */
export function textIn(locale: string): DrawText {
  return (x, y, size, fill, body, extra = '') =>
    `<text x="${x}" y="${y}" font-family="Bungee" font-size="${size}" fill="${fill}" ${extra}>${esc(body.toLocaleUpperCase(locale))}</text>`;
}

/** The headline: who cleared it fastest, or that nobody has yet. */
export function recapTitle(i18n: I18n, data: RecapData): string {
  const best = data.rows[0];
  if (best?.status === 'won') return i18n._('{name} clears it in {moves}', { name: best.name, moves: best.playerMoves });
  return data.rows.length > 0 ? i18n._('Nobody cleared it yet') : i18n._('Nobody played yet');
}

function scopeLabel(i18n: I18n, scope: RecapData['scope']): string {
  if (scope === 'server') return i18n._('This server');
  return scope === 'chat' ? i18n._('This chat') : i18n._('Everyone');
}

/** Shortens text to about `max` characters (Bungee is wide, so names get a tight budget). */
export function clip(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function recapSvg(data: RecapData, i18n: I18n): string {
  const text = textIn(i18n.locale);
  const p: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${RECAP_WIDTH}" height="${RECAP_HEIGHT}" viewBox="0 0 ${RECAP_WIDTH} ${RECAP_HEIGHT}">`,
    `<rect width="${RECAP_WIDTH}" height="${RECAP_HEIGHT}" fill="${C.bg}"/>`,
  ];
  for (let x = 48; x < RECAP_WIDTH; x += 48)
    p.push(`<rect x="${x}" y="0" width="1" height="${RECAP_HEIGHT}" fill="#ffffff" fill-opacity="0.04"/>`);
  for (let y = 48; y < RECAP_HEIGHT; y += 48)
    p.push(`<rect x="0" y="${y}" width="${RECAP_WIDTH}" height="1" fill="#ffffff" fill-opacity="0.04"/>`);

  const heading = i18n._('Rok · Quest #{number} · {scope}', { number: data.number, scope: scopeLabel(i18n, data.scope) });
  p.push(text(28, 44, 12, C.cyan, heading, 'letter-spacing="0.5"'));
  const title = clip(recapTitle(i18n, data), 26);
  p.push(text(30, 85, 30, C.ink, title), text(28, 82, 30, C.lime, title));

  if (data.serverStreak) {
    const lit = data.serverStreak.days > 0;
    p.push(
      `<rect x="666" y="24" width="106" height="68" rx="16" fill="${C.ink}"/>`,
      `<rect x="666" y="24" width="106" height="62" rx="16" fill="${C.panel}" stroke="${C.ink}" stroke-width="3"/>`,
      `<path d="${FLAME_PATH}" transform="translate(684 34) scale(1.2)" fill="${lit ? C.orange : C.dim}" stroke="${C.ink}" stroke-width="1.6"/>`,
      text(716, 62, 26, lit ? C.orange : C.muted, String(data.serverStreak.days)),
      text(719, 79, 8, C.muted, i18n._('server streak'), 'text-anchor="middle"'),
    );
  }

  const top = 108;
  const rowH = 44;
  data.rows.slice(0, RECAP_ROWS).forEach((row, i) => {
    const y = top + i * rowH;
    if (i % 2 === 0) p.push(`<rect x="26" y="${y}" width="748" height="${rowH - 4}" rx="10" fill="${C.panel}"/>`);
    const mid = y + (rowH - 4) / 2;
    const won = row.status === 'won';
    p.push(text(40, mid + 6, 15, i === 0 && won ? C.lime : C.muted, row.rank === null ? '-' : String(row.rank)));
    p.push(
      `<rect x="72" y="${mid - 12}" width="24" height="24" rx="7" fill="${AVATAR[i % AVATAR.length]}" stroke="${C.ink}" stroke-width="2"/>`,
      text(84, mid + 5, 12, C.ink, row.name[0] ?? '?', 'text-anchor="middle"'),
      text(108, mid + 5, 13, C.text, clip(row.name, 11)),
    );
    for (let s = 0; s < 3; s++) {
      p.push(
        `<path d="${STAR_PATH}" transform="translate(${190 + s * 20} ${mid - 7}) scale(0.6)" fill="${s < row.stars ? C.star : C.dim}"/>`,
      );
    }
    // Tiles: up to 40 on a line, wrapping to a second.
    const tiles = row.quality ?? Array.from({ length: row.playerMoves }, () => null);
    const perLine = 40;
    const lines = Math.ceil(tiles.length / perLine);
    tiles.slice(0, perLine * 2).forEach((q, t) => {
      const line = Math.floor(t / perLine);
      const tx = 268 + (t % perLine) * 12.4;
      const ty = mid - (lines > 1 ? 11 : 4) + line * 12;
      p.push(`<rect x="${tx}" y="${ty}" width="9" height="9" rx="2" fill="${q === null ? C.dim : TILE[tileKind(q)]}"/>`);
    });
    if (row.status === 'playing') p.push(text(762, mid + 5, 9, C.cyan, i18n._('playing'), 'text-anchor="end"'));
    else if (!won) p.push(text(762, mid + 5, 9, C.muted, i18n._('missed'), 'text-anchor="end"'));
  });
  if (data.rows.length === 0) p.push(text(400, 220, 14, C.muted, i18n._('Be the first to clear it today'), 'text-anchor="middle"'));

  if (data.more > 0) {
    p.push(text(28, 384, 10, C.muted, i18n._('{more, plural, one {+# more player} other {+# more players}}', { more: data.more })));
  }
  p.push(
    `<rect x="516" y="366" width="258" height="34" rx="10" fill="${C.ink}"/>`,
    `<rect x="516" y="364" width="258" height="30" rx="10" fill="${C.lime}" stroke="${C.ink}" stroke-width="2"/>`,
    text(645, 384, 10, C.ink, i18n._("Play today's quest in Rok"), 'text-anchor="middle"'),
    '</svg>',
  );
  return p.join('');
}

/** Same grouping as the app's move tiles: every non-error move is good. */
function tileKind(q: MoveQuality): keyof typeof TILE {
  return q === 'inaccuracy' || q === 'mistake' || q === 'blunder' ? q : 'good';
}

export async function recapPng(data: RecapData, locale: Locale): Promise<Buffer> {
  const image = await renderAsync(recapSvg(data, i18nFor(locale)), {
    font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Bungee' },
    fitTo: { mode: 'original' },
  });
  return image.asPng();
}
