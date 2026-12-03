import { describe, expect, it } from 'vitest';
import { GLOSSARY } from './glossary';

describe('glossary', () => {
  it('keeps every definition short and plain', () => {
    for (const [id, { title, text }] of Object.entries(GLOSSARY)) {
      expect(title.length, id).toBeGreaterThan(0);
      expect(text.length, id).toBeLessThanOrEqual(160);
      // House style: no em or en dashes in user-facing copy.
      expect(`${title} ${text}`, id).not.toMatch(/[\u2013\u2014]/);
      expect(text.trim().endsWith('.'), id).toBe(true);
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
