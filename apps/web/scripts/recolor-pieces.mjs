// Writes the unlockable piece sets (Gold, Glow) as recolored copies of the Chessnut SVGs in
// src/assets/pieces/chessnut. Run after changing a color: `node apps/web/scripts/recolor-pieces.mjs`.
// The outputs are derived works of Chessnut (Apache 2.0); see src/assets/CREDITS.md.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PIECES = join(dirname(fileURLToPath(import.meta.url)), '../src/assets/pieces');
const KEYS = ['w', 'b'].flatMap((c) => ['K', 'Q', 'R', 'B', 'N', 'P'].map((r) => c + r));

/**
 * Chessnut draws white pieces with #fff bodies and #000 lines (unfilled paths are line-colored details), and
 * black pieces as unfilled (so black) bodies with #f2f2f2 details. `body` and `line` replace those per army.
 */
function recolor(svg, white, { body, line }) {
  const out = svg.replace('<svg ', `<svg fill="${white ? line : body}" `);
  return white ? out.replaceAll('"#fff"', `"${body}"`).replaceAll('"#000"', `"${line}"`) : out.replaceAll('"#f2f2f2"', `"${line}"`);
}

/** A soft colored outline around the whole piece (grown silhouette plus a small glow). */
function outline(svg, color) {
  const open = svg.indexOf('>') + 1;
  const close = svg.lastIndexOf('</svg>');
  const filter =
    '<defs><filter id="o" x="-15%" y="-15%" width="130%" height="130%">' +
    '<feMorphology in="SourceAlpha" operator="dilate" radius="16" result="d"/>' +
    `<feFlood flood-color="${color}"/><feComposite in2="d" operator="in" result="o"/>` +
    '<feGaussianBlur in="o" stdDeviation="14" result="g"/>' +
    '<feMerge><feMergeNode in="g"/><feMergeNode in="o"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
  return `${svg.slice(0, open)}${filter}<g filter="url(#o)">${svg.slice(open, close)}</g></svg>`;
}

const SETS = {
  gold: (svg, white) => recolor(svg, white, white ? { body: '#ffd76a', line: '#5a3800' } : { body: '#7a4a14', line: '#ffd76a' }),
  glow: (svg, white) => outline(svg, white ? '#b8ff3c' : '#ff4fd8'),
};

for (const [name, make] of Object.entries(SETS)) {
  mkdirSync(join(PIECES, name), { recursive: true });
  for (const key of KEYS) {
    const svg = readFileSync(join(PIECES, 'chessnut', `${key}.svg`), 'utf8');
    writeFileSync(join(PIECES, name, `${key}.svg`), make(svg, key.startsWith('w')));
  }
}
