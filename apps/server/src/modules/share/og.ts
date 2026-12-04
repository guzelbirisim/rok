import { type GameRecord, gameImagePath, gamePath, gameTitle, movesText, resultText } from '@rok/shared';
import { BOARD_PX } from './board-image';

export interface OgMeta {
  title: string;
  description: string;
  /** Absolute URLs. */
  url: string;
  /** Null for games without a board picture (Chaos). */
  image: string | null;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);
}

export function gameOgMeta(game: GameRecord, publicUrl: string): OgMeta {
  return {
    title: gameTitle(game),
    description: `${resultText(game)} in ${movesText(game.moves.length)}.`,
    url: publicUrl + gamePath(game.id),
    image: game.meta?.chaos ? null : publicUrl + gameImagePath(game.id),
  };
}

/** Puts Open Graph / Twitter card tags (and the page title) into the SPA's index.html. */
export function injectOgMeta(indexHtml: string, meta: OgMeta): string {
  const title = escapeHtml(meta.title);
  const image = meta.image;
  const tags = [
    ['property', 'og:site_name', 'Rok'],
    ['property', 'og:type', 'website'],
    ['property', 'og:title', meta.title],
    ['property', 'og:description', meta.description],
    ['property', 'og:url', meta.url],
    ...(image
      ? [
          ['property', 'og:image', image],
          ['property', 'og:image:width', String(BOARD_PX)],
          ['property', 'og:image:height', String(BOARD_PX)],
        ]
      : []),
    ['name', 'description', meta.description],
    ['name', 'twitter:card', image ? 'summary_large_image' : 'summary'],
    ['name', 'twitter:title', meta.title],
    ['name', 'twitter:description', meta.description],
    ...(image ? [['name', 'twitter:image', image]] : []),
  ]
    .map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeHtml(value!)}">`)
    .join('\n    ');
  // Function replacers so "$&" and friends in names are not treated as patterns.
  const withTitle = /<title>[\s\S]*?<\/title>/.test(indexHtml)
    ? indexHtml.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
    : indexHtml.replace('</head>', () => `<title>${title}</title>\n  </head>`);
  return withTitle.replace('</head>', () => `  ${tags}\n  </head>`);
}
