import type { SessionSummary } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { inEnglish } from '@/lib/i18n/testing';
import { memberStatus, seatsLeftText } from './people';

const user = (id: string) => ({ id, name: id, avatarUrl: '' });
const session = (mode: SessionSummary['mode'], ids: (string | null)[]): SessionSummary =>
  ({
    id: `${mode}-${ids.join()}`,
    mode,
    status: 'active',
    hostId: null,
    challengeId: null,
    createdAt: 0,
    startedAt: null,
    config: {},
    seats: ids.map((id, i) => ({ id: `s${i}`, team: `t${i}`, label: `Seat ${i}`, user: id ? user(id) : null })),
  }) as unknown as SessionSummary;

describe('memberStatus', () => {
  it('is free when not seated anywhere', () => {
    expect(memberStatus('kai', [session('standard', ['a', 'b'])], [])).toEqual({ kind: 'free' });
  });

  it('prefers a game being played over a table being filled', () => {
    const live = [session('bughouse', ['kai', 'b', 'c', 'd'])];
    const tables = [session('handbrain', ['kai', null])];
    expect(memberStatus('kai', live, tables)).toEqual({ kind: 'playing', mode: 'bughouse' });
    expect(memberStatus('kai', [], tables)).toEqual({ kind: 'table', mode: 'handbrain' });
  });
});

describe('seatsLeftText', () => {
  it('counts free seats', () => {
    expect(inEnglish(seatsLeftText(session('bughouse', ['a', null, 'c', 'd'])))).toBe('1 seat left');
    expect(inEnglish(seatsLeftText(session('bughouse', ['a', null, null, 'd'])))).toBe('2 seats left');
    expect(inEnglish(seatsLeftText(session('standard', ['a', 'b'])))).toBe('full');
  });
});
