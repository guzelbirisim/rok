import { describe, expect, it } from 'vitest';
import { gameContext, Screens, settingContext } from './screens';
import { ScreenTaps, type Tap } from './taps';

const button: Tap = { key: 'play', interactive: true, target: 'button' };
const text: Tap = { key: 'caption', interactive: false, target: 'text' };

describe('ScreenTaps', () => {
  it('counts one burst for three quick taps on one element, however long it goes on', () => {
    const taps = new ScreenTaps();
    expect([0, 200, 400, 600, 800].map((at) => taps.tap(button, at))).toEqual([false, false, true, false, false]);
    expect(taps.rageTaps).toBe(1);
  });

  it('starts a new burst after a pause or on another element', () => {
    const taps = new ScreenTaps();
    for (const at of [0, 100, 200]) taps.tap(button, at);
    // A pause longer than the window: the same element can burst again.
    expect([1500, 1600, 1700].map((at) => taps.tap(button, at))).toEqual([false, false, true]);
    // Alternating elements never burst.
    expect([2000, 2100, 2200, 2300].map((at, i) => taps.tap(i % 2 ? text : button, at))).toEqual([false, false, false, false]);
    expect(taps.rageTaps).toBe(2);
  });

  it('counts dead taps and the first tap on something interactive', () => {
    const taps = new ScreenTaps();
    taps.tap(text, 300);
    taps.tap(text, 900);
    taps.tap(button, 2500);
    taps.tap(button, 4000);
    expect({ taps: taps.taps, dead: taps.deadTaps, first: taps.firstTap }).toEqual({ taps: 4, dead: 2, first: 2500 });
  });
});

describe('Screens', () => {
  it('counts only visible time, flags bounces and starts fresh on the next screen', () => {
    let now = 1000;
    const screens = new Screens('/play', () => now, true);
    now += 1500;
    screens.tap(text);
    expect(screens.leave()).toMatchObject({ route: '/play', stay: 0, bounce: true, taps: 1, deadTaps: 1 });
    screens.setVisible(false);
    now += 60_000; // hidden for a minute: not time on the screen
    screens.setVisible(true);
    now += 1000;
    const left = screens.open('/settings');
    expect(left).toMatchObject({ route: '/play', stay: 0, bounce: false, firstTap: undefined });
    expect([screens.route, screens.from]).toEqual(['/settings', '/play']);
    now += 12_000;
    expect(screens.leave()).toMatchObject({ route: '/settings', stay: 10, taps: 0 });
  });

  it('gives a setting change its cue, the screen before and the game phase', () => {
    let now = 0;
    const screens = new Screens('/s/$id', () => now, true);
    screens.open('/settings');
    now = 7000;
    const game = { phase: 'playing' as const, plies: 12, startedAt: 0 };
    expect(settingContext(screens, { cue: 'gameStart', ago: 2600 }, game)).toEqual({
      cue: 'gameStart',
      cueAgo: 2000,
      from: '/s/$id',
      onScreen: 5,
      phase: 'playing',
    });
    expect(settingContext(screens, null, null)).toMatchObject({ cue: undefined, cueAgo: undefined, phase: 'none' });
  });

  it('marks trouble only within 10 s and game time only while playing', () => {
    const playing = { phase: 'playing' as const, plies: 25, startedAt: 1_000_000 };
    expect(gameContext(playing, { now: 50_000, wallNow: 1_400_000, longTaskAt: 45_000, wsCloseAt: 30_000 })).toEqual({
      phase: 'playing',
      plies: 20,
      gameTime: 300,
      lag: true,
      wsDrop: false,
    });
    const ended = { ...playing, phase: 'ended' as const };
    expect(gameContext(ended, { now: 0, wallNow: 1_400_000, longTaskAt: null, wsCloseAt: null })).toMatchObject({ gameTime: undefined });
    expect(gameContext(null, { now: 0, wallNow: 0, longTaskAt: null, wsCloseAt: null })).toMatchObject({ phase: 'none', plies: undefined });
  });
});
