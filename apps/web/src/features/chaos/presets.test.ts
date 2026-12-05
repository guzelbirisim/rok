import { i18n } from '@lingui/core';
import { CHAOS_NO_DRAFT_VARIANTS, type ChaosConfig, chaosConfigSchema, chaosQueueSetupSchema } from '@rok/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { cachedCompiler, compileSource } from '@/lib/i18n/compile';
import { CHAOS_PICKS, DUEL_PRESETS, duelConfigFor, isDuelPick, queueSetupFor, sameQueueSetup } from './presets';

const custom: ChaosConfig = {
  mutators: { variant: 'koth', guests: true, fog: true, draft: false },
  timeControl: { initialMs: 180_000, incrementMs: 2_000 },
  color: 'white',
};

// sameQueueSetup compares labels rendered with the app's i18n.
beforeAll(() => {
  i18n.setMessagesCompiler(cachedCompiler(compileSource));
  i18n.loadAndActivate({ locale: 'en', messages: {} });
});

describe('chaos lobby presets', () => {
  it('sends a valid duel for every duel tile', () => {
    for (const pick of CHAOS_PICKS.filter(isDuelPick)) {
      const config = duelConfigFor(pick, custom);
      expect(chaosConfigSchema.safeParse(config).success).toBe(true);
      if (pick !== 'custom') expect(config.mutators).toBe(DUEL_PRESETS[pick]);
    }
  });

  it('plays presets on the Custom clock with random colors, and Custom as picked', () => {
    expect(duelConfigFor('atomic', custom)).toEqual({ mutators: DUEL_PRESETS.atomic, timeControl: custom.timeControl, color: 'random' });
    expect(duelConfigFor('custom', custom)).toBe(custom);
    expect(duelConfigFor('surprise', custom).mutators).toBe('roll');
  });

  it('never mixes Draft with a variant that refuses it', () => {
    for (const mutators of Object.values(DUEL_PRESETS)) {
      if (mutators !== 'roll' && mutators.draft) expect(CHAOS_NO_DRAFT_VARIANTS).not.toContain(mutators.variant);
    }
  });

  it('builds Winner stays setups the server accepts', () => {
    expect(chaosQueueSetupSchema.safeParse(queueSetupFor(custom)).success).toBe(true);
    expect(queueSetupFor(custom).mutators).toBe('roll');
    expect(queueSetupFor(custom, true).mutators).toEqual(custom.mutators);
    expect(sameQueueSetup(queueSetupFor(custom), { mutators: 'roll', timeControl: { incrementMs: 2_000, initialMs: 180_000 } })).toBe(true);
    expect(sameQueueSetup(queueSetupFor(custom), queueSetupFor(custom, true))).toBe(false);
  });
});
