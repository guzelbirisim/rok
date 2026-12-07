import { describe, expect, it } from 'vitest';
import { migrateSettings, sanitizeSettings } from './settings';

describe('settings migration', () => {
  it.each(['mint', 'ocean', 'candy', 'grape'])('maps the old %s theme to grape', (old) => {
    const migrated = migrateSettings({ boardTheme: old, sound: false }, 1);
    expect(sanitizeSettings(migrated)).toEqual({ boardTheme: 'grape', sound: false });
  });

  it('keeps a version 2 theme', () => {
    expect(sanitizeSettings(migrateSettings({ boardTheme: 'mint' }, 2))).toEqual({ boardTheme: 'mint' });
  });

  it('drops unknown values so the defaults apply', () => {
    expect(sanitizeSettings({ boardTheme: 'candy', pieceSet: 'wood', sound: 'yes', seenTips: ['a', 3] })).toEqual({ seenTips: ['a'] });
    expect(sanitizeSettings(null)).toEqual({});
  });

  it('keeps a valid pieceSet', () => {
    expect(sanitizeSettings({ pieceSet: 'classic' })).toEqual({ pieceSet: 'classic' });
    expect(sanitizeSettings(migrateSettings({ pieceSet: 'chessnut' }, 1))).toEqual({ boardTheme: 'grape', pieceSet: 'chessnut' });
  });

  it('keeps a known language and drops the rest', () => {
    expect(sanitizeSettings({ language: 'tr' })).toEqual({ language: 'tr' });
    expect(sanitizeSettings({ language: 'auto' })).toEqual({ language: 'auto' });
    expect(sanitizeSettings({ language: 'de' })).toEqual({ language: 'de' });
    expect(sanitizeSettings({ language: 'xx' })).toEqual({});
  });
});
