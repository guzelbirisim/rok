import { i18n } from '@lingui/core';
import { CHAOS_REASONS, CHAOS_VARIANT_NAMES, CHAOS_VARIANTS, chaosLabel } from '@rok/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { cachedCompiler, compileSource } from '@/lib/i18n/compile';
import { inEnglish } from '@/lib/i18n/testing';
import { VARIANT_COPY } from './copy';
import { CHAOS_RESULT_REASONS, mutatorsLabel } from './labels';

// mutatorsLabel renders with the app's i18n, as it does while the page renders.
beforeAll(() => {
  i18n.setMessagesCompiler(cachedCompiler(compileSource));
  i18n.loadAndActivate({ locale: 'en', messages: {} });
});

// The shell-safe copies must say exactly what the server says (in English, the source language).
describe('chaos copy', () => {
  it('matches the shared names, labels and result reasons', () => {
    expect(Object.fromEntries(Object.entries(CHAOS_RESULT_REASONS).map(([k, d]) => [k, inEnglish(d)]))).toEqual(CHAOS_REASONS);
    for (const variant of CHAOS_VARIANTS) {
      expect(inEnglish(VARIANT_COPY[variant].name)).toBe(CHAOS_VARIANT_NAMES[variant]);
      for (const [guests, fog, draft] of [
        [false, false, false],
        [true, true, true],
        [true, false, true],
      ]) {
        const mutators = { variant, guests: guests!, fog: fog!, draft: draft! };
        expect(mutatorsLabel(mutators)).toBe(chaosLabel(mutators));
      }
    }
  });
});
