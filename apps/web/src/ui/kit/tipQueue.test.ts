import { describe, expect, it } from 'vitest';
import { dequeueTip, enqueueTip } from './tipQueue';

describe('tip queue', () => {
  it('shows one tip at a time, the next one once the first is gone', () => {
    let queue = enqueueTip([], 'give-time');
    queue = enqueueTip(queue, 'bughouse-2v1');
    // A banner re-registering keeps its place.
    queue = enqueueTip(queue, 'give-time');
    expect(queue[0]).toBe('give-time');
    queue = dequeueTip(queue, 'give-time');
    expect(queue).toEqual(['bughouse-2v1']);
    expect(dequeueTip(queue, 'unknown')).toBe(queue);
  });
});
