import { describe, expect, it } from 'vitest';
import { migrateSettings, sanitizeSettings } from './settings';

describe('settings migration', () => {
  it.each(['mint', 'ocean', 'candy', 'grape'])('maps the old %s theme to grape', (old) => {
    const migrated = migrateSettings({ boardTheme: old }, 1);
    expect(sanitizeSettings(migrated)).toEqual({ boardTheme: 'grape' });
  });

  it('turns the old sound switch into a volume', () => {
    expect(sanitizeSettings(migrateSettings({ sound: false, boardTheme: 'mint' }, 2))).toEqual({ volume: 0, boardTheme: 'mint' });
    expect(sanitizeSettings(migrateSettings({ sound: true }, 2))).toEqual({});
    expect(sanitizeSettings(migrateSettings({ sound: false, boardTheme: 'mint' }, 1))).toEqual({ volume: 0, boardTheme: 'grape' });
  });

  it('keeps a volume in range and known muted kinds', () => {
    expect(sanitizeSettings({ volume: 140, mutedSounds: ['turn', 'nope', 'turn', 3] })).toEqual({ volume: 100, mutedSounds: ['turn'] });
    expect(sanitizeSettings({ volume: 33.6 })).toEqual({ volume: 34 });
    expect(sanitizeSettings({ volume: '50', mutedSounds: 'moves' })).toEqual({});
  });

  it('keeps a version 2 theme', () => {
    expect(sanitizeSettings(migrateSettings({ boardTheme: 'mint' }, 2))).toEqual({ boardTheme: 'mint' });
  });

  it('drops unknown values so the defaults apply', () => {
    expect(sanitizeSettings({ boardTheme: 'candy', pieceSet: 'wood', volume: Number.NaN, seenTips: ['a', 3] })).toEqual({
      seenTips: ['a'],
    });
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
