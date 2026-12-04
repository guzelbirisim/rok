import { CHAOS_REASONS, CHAOS_VARIANT_NAMES, CHAOS_VARIANTS, chaosLabel } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { VARIANT_COPY } from './copy';
import { CHAOS_RESULT_REASONS, mutatorsLabel } from './labels';

// The shell-safe copies must say exactly what the server says.
describe('chaos copy', () => {
  it('matches the shared names, labels and result reasons', () => {
    expect(CHAOS_RESULT_REASONS).toEqual(CHAOS_REASONS);
    for (const variant of CHAOS_VARIANTS) {
      expect(VARIANT_COPY[variant].name).toBe(CHAOS_VARIANT_NAMES[variant]);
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
