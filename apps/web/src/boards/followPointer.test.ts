import { describe, expect, it, vi } from 'vitest';
import { followPointer } from './followPointer';

function pointer(type: string, pointerId: number, x = 0, y = 0): Event {
  return Object.assign(new Event(type), { pointerId, clientX: x, clientY: y });
}

function setup() {
  const target = new EventTarget();
  const follower = { move: vi.fn(), end: vi.fn(), cancel: vi.fn() };
  const stop = followPointer(target, 1, follower);
  return { target, follower, stop };
}

describe('followPointer', () => {
  it('ignores other pointers moving and lifting', () => {
    const { target, follower } = setup();
    target.dispatchEvent(pointer('pointermove', 2, 50, 50));
    target.dispatchEvent(pointer('pointerup', 2, 50, 50));
    target.dispatchEvent(pointer('pointercancel', 2));
    expect(follower.move).not.toHaveBeenCalled();
    expect(follower.end).not.toHaveBeenCalled();
    expect(follower.cancel).not.toHaveBeenCalled();

    target.dispatchEvent(pointer('pointermove', 1, 10, 20));
    target.dispatchEvent(pointer('pointerup', 1, 30, 40));
    expect(follower.move).toHaveBeenCalledWith(expect.objectContaining({ clientX: 10, clientY: 20 }));
    expect(follower.end).toHaveBeenCalledWith(expect.objectContaining({ clientX: 30, clientY: 40 }));
  });

  it('cancels without ending, and stops listening afterwards', () => {
    const { target, follower } = setup();
    target.dispatchEvent(pointer('pointercancel', 1));
    target.dispatchEvent(pointer('pointerup', 1));
    target.dispatchEvent(pointer('pointermove', 1));
    expect(follower.cancel).toHaveBeenCalledOnce();
    expect(follower.end).not.toHaveBeenCalled();
    expect(follower.move).not.toHaveBeenCalled();
  });

  it('stops early on request', () => {
    const { target, follower, stop } = setup();
    stop();
    target.dispatchEvent(pointer('pointerup', 1));
    expect(follower.end).not.toHaveBeenCalled();
  });
});
