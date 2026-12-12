import confetti from 'canvas-confetti';
import { noteCue } from '@/lib/telemetry/context';

const COLORS = ['#ff6fb5', '#ffd23f', '#3ddc97', '#4cc9f0', '#9b6cff', '#ff9f43'];

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A two-sided burst of candy confetti. Does nothing when the user asked for reduced motion. */
export function burstConfetti(): void {
  if (prefersReducedMotion()) return;
  noteCue('confetti');
  const base = { particleCount: 70, spread: 70, startVelocity: 45, colors: COLORS, ticks: 220, zIndex: 100, disableForReducedMotion: true };
  void confetti({ ...base, angle: 60, origin: { x: 0, y: 0.75 } });
  void confetti({ ...base, angle: 120, origin: { x: 1, y: 0.75 } });
}
