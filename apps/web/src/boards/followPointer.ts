/** The parts of a pointer event a gesture reads. */
export interface PointerPoint {
  pointerId: number;
  clientX: number;
  clientY: number;
  /** The mouse buttons held down, as in `MouseEvent.buttons`. */
  buttons?: number;
}

export interface PointerFollower {
  move(e: PointerPoint): void;
  /** The pointer was released; the gesture is over. */
  end(e: PointerPoint): void;
  /** The browser took the pointer away (scroll, system gesture); the gesture is over and does nothing. */
  cancel(): void;
}

/**
 * Follows one pointer on `target` (usually `window`) until it lifts or is cancelled, ignoring every
 * other pointer, so a second finger can't finish someone else's drag. Returns a stop function for
 * ending early (unmount); `end` and `cancel` already stop.
 */
export function followPointer(target: EventTarget, pointerId: number, follower: PointerFollower): () => void {
  const mine = (e: Event): e is Event & PointerPoint => (e as Partial<PointerPoint>).pointerId === pointerId;
  const onMove = (e: Event) => {
    if (mine(e)) follower.move(e);
  };
  const onUp = (e: Event) => {
    if (!mine(e)) return;
    stop();
    follower.end(e);
  };
  const onCancel = (e: Event) => {
    if (!mine(e)) return;
    stop();
    follower.cancel();
  };
  const stop = () => {
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onCancel);
  };
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onCancel);
  return stop;
}
