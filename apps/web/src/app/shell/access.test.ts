import { isRedirect } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import { Route as IndexRoute } from '@/routes/index';
import { type MatchAccess, routeAccess } from './access';

const root: MatchAccess = { status: 'success', staticData: {} };
const page = (staticData: MatchAccess['staticData'], status = 'success'): MatchAccess => ({ status, staticData });

describe('routeAccess', () => {
  it('protects a destination without a policy, whatever its layouts say', () => {
    expect(routeAccess([{ ...root, staticData: { public: true } }, page({})])).toEqual({
      isPublic: false,
      ownsCompact: false,
      isGame: false,
    });
  });

  it('lets public destinations through', () => {
    expect(routeAccess([root, page({ public: true })]).isPublic).toBe(true);
  });

  it('only gives the compact screen to destinations that have one', () => {
    expect(routeAccess([root, page({ compact: true })]).ownsCompact).toBe(true);
    expect(routeAccess([{ ...root, staticData: { compact: true } }, page({})]).ownsCompact).toBe(false);
  });

  it('treats not-found pages as public with no compact view', () => {
    expect(routeAccess([{ ...root, _notFound: true }])).toEqual({ isPublic: true, ownsCompact: false, isGame: false });
    expect(routeAccess([root, page({ compact: true }, 'notFound')])).toEqual({ isPublic: true, ownsCompact: false, isGame: false });
  });

  it('protects when nothing matched yet', () => {
    expect(routeAccess([])).toEqual({ isPublic: false, ownsCompact: false, isGame: false });
  });

  it('marks game screens so phones can hide the tab bar', () => {
    expect(routeAccess([root, page({ game: true })]).isGame).toBe(true);
    expect(routeAccess([{ ...root, staticData: { game: true } }, page({})]).isGame).toBe(false);
  });
});

describe('the / route', () => {
  it('redirects to the daily quest', () => {
    let thrown: unknown;
    try {
      (IndexRoute.options.beforeLoad as () => void)();
    } catch (err) {
      thrown = err;
    }
    expect(isRedirect(thrown)).toBe(true);
    expect((thrown as { options: { to: string } }).options.to).toBe('/daily');
  });
});
