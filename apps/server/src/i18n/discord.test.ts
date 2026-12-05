import { describe, expect, it } from 'vitest';
import { channelLocale, userLocale } from './discord';

describe('Discord interaction languages', () => {
  it('posts in the channel use the server language first', () => {
    expect(channelLocale({ locale: 'en-US', guild_locale: 'tr' })).toBe('tr');
    expect(channelLocale({ locale: 'tr', guild_locale: 'en-US' })).toBe('en');
  });

  it('falls back to the launcher in DMs or when the server language is unknown', () => {
    expect(channelLocale({ locale: 'tr' })).toBe('tr');
    expect(channelLocale({ locale: 'tr', guild_locale: 'de' })).toBe('tr');
    expect(channelLocale({})).toBe('en');
  });

  it('private replies use the user language first', () => {
    expect(userLocale({ locale: 'tr', guild_locale: 'en-US' })).toBe('tr');
    expect(userLocale({ locale: 'ja', guild_locale: 'tr' })).toBe('tr');
    expect(userLocale({ locale: 'ja' })).toBe('en');
  });
});
