import { describe, expect, it } from 'vitest';
import { type KeyContext, moveKeyTarget } from './moveKeys';

const idle: KeyContext = { interactive: false, typing: false, modified: false, handled: false, dialog: false };

describe('moveKeyTarget', () => {
  it('steps with the arrows, Up and Home go to the start, Down and End to the newest move', () => {
    expect(moveKeyTarget('ArrowLeft', 3, 6, idle)).toBe(2);
    expect(moveKeyTarget('ArrowRight', 3, 6, idle)).toBe(4);
    expect(moveKeyTarget('ArrowUp', 3, 6, idle)).toBe(-1);
    expect(moveKeyTarget('Home', 3, 6, idle)).toBe(-1);
    expect(moveKeyTarget('ArrowDown', 3, 6, idle)).toBe(6);
    expect(moveKeyTarget('End', 3, 6, idle)).toBe(6);
  });

  it('leaves the key alone at either end, so it can still scroll the page', () => {
    expect(moveKeyTarget('ArrowRight', 6, 6, idle)).toBeNull();
    expect(moveKeyTarget('ArrowDown', 6, 6, idle)).toBeNull();
    expect(moveKeyTarget('ArrowLeft', -1, 6, idle)).toBeNull();
    expect(moveKeyTarget('ArrowUp', -1, 6, idle)).toBeNull();
  });

  it('ignores typing, shortcuts, handled events and other keys', () => {
    expect(moveKeyTarget('ArrowLeft', 3, 6, { ...idle, typing: true })).toBeNull();
    // Cmd+Left is the browser's Back.
    expect(moveKeyTarget('ArrowLeft', 3, 6, { ...idle, modified: true })).toBeNull();
    // The promotion picker uses the arrows itself.
    expect(moveKeyTarget('ArrowLeft', 3, 6, { ...idle, handled: true })).toBeNull();
    // A confirm dialog is open: the game behind it stays put.
    expect(moveKeyTarget('ArrowLeft', 3, 6, { ...idle, dialog: true })).toBeNull();
    expect(moveKeyTarget('a', 3, 6, idle)).toBeNull();
  });

  it('still steps with focus on a button', () => {
    expect(moveKeyTarget('ArrowLeft', 3, 6, { ...idle, interactive: true })).toBe(2);
  });

  it('does nothing before the first move', () => {
    expect(moveKeyTarget('ArrowLeft', -1, -1, idle)).toBeNull();
    expect(moveKeyTarget('ArrowDown', -1, -1, idle)).toBeNull();
  });
});
