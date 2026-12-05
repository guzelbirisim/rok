import { describe, expect, it } from 'vitest';
import { canReview, modeReplayView } from './modeReplay';

describe('modeReplayView', () => {
  it('replays removed modes (old Vote chess games) and plain chess from their moves', () => {
    expect(modeReplayView('vote')).toBeUndefined();
    expect(modeReplayView('standard')).toBeUndefined();
    expect(modeReplayView('no-such-mode')).toBeUndefined();
  });

  it("opens a mode's own replay screen when it has one", () => {
    expect(modeReplayView('chaos')).toBeDefined();
  });
});

describe('canReview', () => {
  it('reviews plain chess, old Vote chess games included, but not Chaos', () => {
    expect(canReview('standard')).toBe(true);
    expect(canReview('vote')).toBe(true);
    expect(canReview('chaos')).toBe(false);
  });
});
