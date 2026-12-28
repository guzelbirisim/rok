import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { I18n } from '@lingui/core';
import { renderAsync } from '@resvg/resvg-js';
import type { DailyServerStreak, DailyStatus, Locale, MoveQuality, QuestStars } from '@rok/shared';
import { i18nFor } from '../../i18n';

export const RECAP_WIDTH = 800;
export const RECAP_HEIGHT = 418;
/** A player's own card has one row. */
export const PLAYER_CARD_HEIGHT = 218;
/** Rows that fit under the title. */
export const RECAP_ROWS = 5;

/** What the channel recap shows; only built for viewers who may see that day's results. */
export interface RecapData {
  number: number;
  /** Whose results: a server's, a DM's chat, everyone's, or one player's own (their /share). */
  scope: 'server' | 'chat' | 'everyone' | 'player';
  /** Finished players best first, then people still playing (earliest start first). */
  rows: {
    /** Place on the board; null while still playing, and on a player's own card. */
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

interface Face {
  /** The advance width in em of the code point's glyph, if the face has one. */
  advance(cp: number): number | undefined;
  /** The advance of the missing-glyph box. */
  notdef: number;
}

/** A TrueType face's advance widths, from its Unicode BMP cmap (format 4) and hmtx tables. */
function readFace(file: string): Face {
  const b = readFileSync(file);
  const tables = new Map<string, number>();
  for (let i = 0; i < b.readUInt16BE(4); i++) tables.set(b.toString('latin1', 12 + 16 * i, 16 + 16 * i), b.readUInt32BE(20 + 16 * i));
  const at = (tag: string) => {
    const offset = tables.get(tag);
    if (offset === undefined) throw new Error(`${file} has no ${tag} table`);
    return offset;
  };
  const em = b.readUInt16BE(at('head') + 18);
  const metrics = b.readUInt16BE(at('hhea') + 34);
  const hmtx = at('hmtx');
  const width = (glyph: number) => b.readUInt16BE(hmtx + 4 * Math.min(glyph, metrics - 1)) / em;
  const cmap = at('cmap');
  let sub = -1;
  for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) {
    const record = cmap + 4 + 8 * i;
    if (b.readUInt16BE(record) === 3 && b.readUInt16BE(record + 2) === 1) sub = cmap + b.readUInt32BE(record + 4);
  }
  if (sub < 0 || b.readUInt16BE(sub) !== 4) throw new Error(`${file} has no format 4 Unicode cmap`);
  const segments = b.readUInt16BE(sub + 6) / 2;
  const ends = sub + 14;
  const starts = ends + 2 * segments + 2;
  const deltas = starts + 2 * segments;
  const ranges = deltas + 2 * segments;
  const glyphOf = (cp: number) => {
    if (cp > 0xffff) return 0;
    for (let s = 0; s < segments; s++) {
      if (cp > b.readUInt16BE(ends + 2 * s)) continue;
      const start = b.readUInt16BE(starts + 2 * s);
      if (cp < start) return 0;
      const delta = b.readUInt16BE(deltas + 2 * s);
      const range = b.readUInt16BE(ranges + 2 * s);
      if (range === 0) return (cp + delta) & 0xffff;
      const glyph = b.readUInt16BE(ranges + 2 * s + range + 2 * (cp - start));
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
    return 0;
  };
  return {
    advance: (cp) => {
      const glyph = glyphOf(cp);
      return glyph === 0 ? undefined : width(glyph);
    },
    notdef: width(0),
  };
}

let faces: Face[] | undefined;
const advances = new Map<number, number>();

/** A code point's advance in em: from the first face that has it, as resvg falls back, else the missing-glyph box. */
function advance(cp: number): number {
  let em = advances.get(cp);
  if (em === undefined) {
    faces ??= FONT_FILES.map(readFace);
    em = faces.map((f) => f.advance(cp)).find((a) => a !== undefined) ?? faces[0]?.notdef ?? 1;
    advances.set(cp, em);
  }
  return em;
}

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Bungee text measured as `textIn` draws it in one language. */
export interface Measure {
  /** Width in pixels of `body` at `size`, with `spacing` (letter-spacing) after every character; kerning aside. */
  width(body: string, size: number, spacing?: number): number;
  /** `body`, shortened with "…" if needed so it draws within `room` pixels. */
  fit(body: string, size: number, room: number, spacing?: number): string;
}

/** Measures Bungee text as `textIn` draws it in this language, so text can be fitted to the room it has. */
export function measureIn(locale: string): Measure {
  const width = (body: string, size: number, spacing = 0) => {
    let w = 0;
    for (const ch of body.toLocaleUpperCase(locale)) w += advance(ch.codePointAt(0) ?? 0) * size + spacing;
    return w;
  };
  const fit = (body: string, size: number, room: number, spacing = 0) => {
    if (width(body, size, spacing) <= room) return body;
    let kept = '';
    for (const { segment } of graphemes.segment(body)) {
      if (width(`${kept}${segment}…`, size, spacing) > room) break;
      kept += segment;
    }
    return `${kept.trimEnd()}…`;
  };
  return { width, fit };
}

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

/** The headline: who cleared it fastest, or that nobody has yet (or that this player didn't). */
export function recapTitle(i18n: I18n, data: RecapData): string {
  const best = data.rows[0];
  if (best?.status === 'won') return i18n._('{name} clears it in {moves}', { name: best.name, moves: best.playerMoves });
  if (best && data.scope === 'player') return i18n._("{name} didn't clear it", { name: best.name });
  return data.rows.length > 0 ? i18n._('Nobody cleared it yet') : i18n._('Nobody played yet');
}

function scopeLabel(i18n: I18n, scope: Exclude<RecapData['scope'], 'player'>): string {
  if (scope === 'server') return i18n._('This server');
  return scope === 'chat' ? i18n._('This chat') : i18n._('Everyone');
}

export function recapSvg(data: RecapData, i18n: I18n): string {
  const text = textIn(i18n.locale);
  const { fit, width } = measureIn(i18n.locale);
  const height = data.scope === 'player' ? PLAYER_CARD_HEIGHT : RECAP_HEIGHT;
  const p: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${RECAP_WIDTH}" height="${height}" viewBox="0 0 ${RECAP_WIDTH} ${height}">`,
    `<rect width="${RECAP_WIDTH}" height="${height}" fill="${C.bg}"/>`,
  ];
  for (let x = 48; x < RECAP_WIDTH; x += 48)
    p.push(`<rect x="${x}" y="0" width="1" height="${height}" fill="#ffffff" fill-opacity="0.04"/>`);
  for (let y = 48; y < height; y += 48)
    p.push(`<rect x="0" y="${y}" width="${RECAP_WIDTH}" height="1" fill="#ffffff" fill-opacity="0.04"/>`);

  const heading =
    data.scope === 'player'
      ? i18n._('Rok · Quest #{number}', { number: data.number })
      : i18n._('Rok · Quest #{number} · {scope}', { number: data.number, scope: scopeLabel(i18n, data.scope) });
  // The streak box starts at 666.
  const room = data.serverStreak ? 620 : 744;
  p.push(text(28, 44, 12, C.cyan, fit(heading, 12, room, 0.5), 'letter-spacing="0.5"'));
  // The headline steps down a size or two, then shortens the name, so the move count stays readable.
  let headline = recapTitle(i18n, data);
  const size = [30, 26].find((s) => width(headline, s) <= room - 2) ?? 22;
  const best = data.rows[0];
  if (best && width(headline, size) > room - 2) {
    const name = fit(best.name, size, room - 2 - (width(headline, size) - width(best.name, size)));
    headline = recapTitle(i18n, { ...data, rows: [{ ...best, name }] });
  }
  const title = fit(headline, size, room - 2);
  p.push(text(30, 85, size, C.ink, title), text(28, 82, size, C.lime, title));

  if (data.serverStreak) {
    const lit = data.serverStreak.days > 0;
    p.push(
      `<rect x="666" y="24" width="106" height="68" rx="16" fill="${C.ink}"/>`,
      `<rect x="666" y="24" width="106" height="62" rx="16" fill="${C.panel}" stroke="${C.ink}" stroke-width="3"/>`,
      `<path d="${FLAME_PATH}" transform="translate(684 34) scale(1.2)" fill="${lit ? C.orange : C.dim}" stroke="${C.ink}" stroke-width="1.6"/>`,
      text(716, 62, 26, lit ? C.orange : C.muted, String(data.serverStreak.days)),
      text(719, 79, 8, C.muted, fit(i18n._('server streak'), 8, 96), 'text-anchor="middle"'),
    );
  }

  // A row: rank, avatar, name up to the stars at 250, stars, two lines of move tiles from 318
  // (30 a line, smaller ones past 60 moves: DAILY_MAX_MOVES is 100) ending by 690, then "playing" or "missed" right-aligned at 762.
  const top = 108;
  const rowH = 44;
  data.rows.slice(0, RECAP_ROWS).forEach((row, i) => {
    const y = top + i * rowH;
    if (i % 2 === 0) p.push(`<rect x="26" y="${y}" width="748" height="${rowH - 4}" rx="10" fill="${C.panel}"/>`);
    const mid = y + (rowH - 4) / 2;
    const won = row.status === 'won';
    if (data.scope !== 'player')
      p.push(text(40, mid + 6, 15, i === 0 && won ? C.lime : C.muted, row.rank === null ? '-' : String(row.rank)));
    p.push(
      `<rect x="72" y="${mid - 12}" width="24" height="24" rx="7" fill="${AVATAR[i % AVATAR.length]}" stroke="${C.ink}" stroke-width="2"/>`,
      text(84, mid + 5, 12, C.ink, row.name[0] ?? '?', 'text-anchor="middle"'),
      text(108, mid + 5, 13, C.text, fit(row.name, 13, 134)),
    );
    for (let s = 0; s < 3; s++) {
      p.push(
        `<path d="${STAR_PATH}" transform="translate(${250 + s * 20} ${mid - 7}) scale(0.6)" fill="${s < row.stars ? C.star : C.dim}"/>`,
      );
    }
    const tiles = row.quality ?? Array.from({ length: row.playerMoves }, () => null);
    const perLine = tiles.length > 60 ? 50 : 30;
    const pitch = 372 / perLine;
    const side = perLine === 30 ? 9 : 5.5;
    const lines = Math.ceil(tiles.length / perLine);
    tiles.slice(0, perLine * 2).forEach((q, t) => {
      const line = Math.floor(t / perLine);
      const tx = 318 + (t % perLine) * pitch;
      const ty = mid - (lines > 1 ? 11 : 4) + line * 12;
      p.push(
        `<rect x="${tx}" y="${ty}" width="${side}" height="${side}" rx="${side / 4.5}" fill="${q === null ? C.dim : TILE[tileKind(q)]}"/>`,
      );
    });
    if (row.status === 'playing') p.push(text(762, mid + 5, 9, C.cyan, fit(i18n._('playing'), 9, 66), 'text-anchor="end"'));
    else if (!won) p.push(text(762, mid + 5, 9, C.muted, fit(i18n._('missed'), 9, 66), 'text-anchor="end"'));
  });
  if (data.rows.length === 0)
    p.push(text(400, 220, 14, C.muted, fit(i18n._('Be the first to clear it today'), 14, 744), 'text-anchor="middle"'));

  if (data.more > 0) {
    const more = i18n._('{more, plural, one {+# more player} other {+# more players}}', { more: data.more });
    p.push(text(28, 384, 10, C.muted, fit(more, 10, 476)));
  }
  p.push(
    `<rect x="516" y="${height - 52}" width="258" height="34" rx="10" fill="${C.ink}"/>`,
    `<rect x="516" y="${height - 54}" width="258" height="30" rx="10" fill="${C.lime}" stroke="${C.ink}" stroke-width="2"/>`,
    text(645, height - 34, 10, C.ink, fit(i18n._("Play today's quest in Rok"), 10, 238), 'text-anchor="middle"'),
    '</svg>',
  );
  return p.join('');
}

/** Same grouping as the app's move tiles: every non-error move is good, a miss counts as a mistake. */
function tileKind(q: MoveQuality): keyof typeof TILE {
  if (q === 'miss') return 'mistake';
  return q === 'inaccuracy' || q === 'mistake' || q === 'blunder' ? q : 'good';
}

export async function recapPng(data: RecapData, locale: Locale): Promise<Buffer> {
  const image = await renderAsync(recapSvg(data, i18nFor(locale)), {
    font: { loadSystemFonts: false, fontFiles: FONT_FILES, defaultFontFamily: 'Bungee' },
    fitTo: { mode: 'original' },
  });
  return image.asPng();
}
