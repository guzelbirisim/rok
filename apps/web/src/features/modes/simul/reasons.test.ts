import { describe, expect, it } from 'vitest';
import { i18nIn, inEnglish } from '@/lib/i18n/testing';
import { reasonText } from '../../session/outcome';
import { simulInfo } from './index';

describe('simul result line', () => {
  it('shows the score in the viewer language, with halves', async () => {
    const line = reasonText('simul-score', simulInfo.reasons, { host: 2.5, friends: 1.5 });
    expect(inEnglish(line)).toBe('Host 2½ – 1½');
    expect((await i18nIn('tr'))._(line)).toBe('Kurucu 2½ – 1½');
  });

  it('shows the English line older games stored as their reason', () => {
    expect(inEnglish(reasonText('Host 2 – 1', simulInfo.reasons))).toBe('Host 2 – 1');
  });
});
