import { describe, expect, it } from 'vitest';
import { APP_HANDLER, COMMAND_TYPE, commandPayloads, DISCORD_LOCALES, MAX_DESCRIPTION } from './commands';

describe('commandPayloads', () => {
  const payloads = commandPayloads();

  it('gives every command a valid name and a description Discord takes in every language', () => {
    for (const command of payloads) {
      expect(command.name).toMatch(/^[a-z0-9_-]{1,32}$/);
      expect(command.name_localizations).toEqual({});
      expect(command.description.length).toBeGreaterThan(0);
      expect(command.description.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
      for (const [locale, text] of Object.entries(command.description_localizations)) {
        expect(DISCORD_LOCALES).toContain(locale);
        expect(text.length, `${command.name} in ${locale}`).toBeGreaterThan(0);
        expect(text.length, `${command.name} in ${locale}`).toBeLessThanOrEqual(MAX_DESCRIPTION);
      }
    }
    expect(new Set(payloads.map((c) => c.name)).size).toBe(payloads.length);
  });

  it('has one entry point, answered by Rok, and every command works in servers, DMs and group DMs', () => {
    const entries = payloads.filter((c) => c.type === COMMAND_TYPE.PRIMARY_ENTRY_POINT);
    expect(entries).toMatchObject([{ name: 'rok', handler: APP_HANDLER }]);
    for (const command of payloads) {
      expect(command.integration_types).toEqual([0, 1]);
      expect(command.contexts).toEqual([0, 1, 2]);
    }
  });
});
