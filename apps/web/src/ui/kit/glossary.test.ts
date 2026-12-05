import { describe, expect, it } from 'vitest';
import { i18nIn, inEnglish } from '@/lib/i18n/testing';
import { GLOSSARY } from './glossary';

describe('glossary', () => {
  it('keeps every definition short and plain', async () => {
    const tr = await i18nIn('tr');
    for (const [id, entry] of Object.entries(GLOSSARY)) {
      for (const [title, text] of [
        [inEnglish(entry.title), inEnglish(entry.text)],
        [tr._(entry.title), tr._(entry.text)],
      ] as const) {
        expect(title.length, id).toBeGreaterThan(0);
        expect(text.length, id).toBeLessThanOrEqual(170);
        // House style: no em or en dashes in user-facing copy.
        expect(`${title} ${text}`, id).not.toMatch(/[\u2013\u2014]/);
        expect(text.trim().endsWith('.'), id).toBe(true);
      }
    }
  });

  it('covers the terms the helper contract promises', () => {
    const promised = [
      'check',
      'checkmate',
      'stalemate',
      'draw',
      'resign',
      'abort',
      'flag',
      'increment',
      'castling',
      'en-passant',
      'promotion',
      'material',
      'eval',
      'accuracy',
      'rematch',
      'open-challenge',
      'table',
      'spectate',
    ];
    for (const id of promised) expect(GLOSSARY, id).toHaveProperty(id);
  });
});
