import type { Howl } from 'howler';
// `?no-inline`: always separate files, so the entry chunk doesn't carry base64 audio.
import blast from '@/assets/sounds/blast.wav?no-inline';
import capture from '@/assets/sounds/capture.wav?no-inline';
import castle from '@/assets/sounds/castle.wav?no-inline';
import check from '@/assets/sounds/check.wav?no-inline';
import click from '@/assets/sounds/click.wav?no-inline';
import crash from '@/assets/sounds/crash.wav?no-inline';
import lose from '@/assets/sounds/lose.wav?no-inline';
import move from '@/assets/sounds/move.wav?no-inline';
import notify from '@/assets/sounds/notify.wav?no-inline';
import oops from '@/assets/sounds/oops.wav?no-inline';
import orbital from '@/assets/sounds/orbital.wav?no-inline';
import promote from '@/assets/sounds/promote.wav?no-inline';
import puff from '@/assets/sounds/puff.wav?no-inline';
import star from '@/assets/sounds/star.wav?no-inline';
import streak from '@/assets/sounds/streak.wav?no-inline';
import tick from '@/assets/sounds/tick.wav?no-inline';
import win from '@/assets/sounds/win.wav?no-inline';
import { useSettings } from '@/stores/settings';

const SOUNDS = {
  move: { src: move, volume: 0.8 },
  capture: { src: capture, volume: 0.9 },
  check: { src: check, volume: 0.8 },
  castle: { src: castle, volume: 0.8 },
  notify: { src: notify, volume: 0.6 },
  win: { src: win, volume: 0.7 },
  lose: { src: lose, volume: 0.6 },
  tick: { src: tick, volume: 0.5 },
  click: { src: click, volume: 0.4 },
  // Daily quest stars (one per star, pitch stepping up), streak +1, and a blunder in review.
  star: { src: star, volume: 0.45 },
  streak: { src: streak, volume: 0.45 },
  oops: { src: oops, volume: 0.4 },
  // Captures by what was taken (pawn, knight or bishop, rook, queen), and a promoted piece landing.
  puff: { src: puff, volume: 0.8 },
  blast: { src: blast, volume: 0.8 },
  crash: { src: crash, volume: 0.8 },
  orbital: { src: orbital, volume: 0.75 },
  promote: { src: promote, volume: 0.6 },
} as const;

export type SoundName = keyof typeof SOUNDS;

const howls = new Map<SoundName, Howl>();
let unlocking = false;

/**
 * Browsers only allow audio after a user gesture, and creating the audio context earlier logs
 * warnings. So howler itself (a separate chunk) and the sounds load on the first tap or key press;
 * anything played before they're ready is skipped.
 */
function unlock(): void {
  if (unlocking) return;
  unlocking = true;
  window.removeEventListener('pointerdown', unlock, true);
  window.removeEventListener('keydown', unlock, true);
  import('howler')
    .then(({ Howl }) => {
      for (const [name, { src, volume }] of Object.entries(SOUNDS) as [SoundName, (typeof SOUNDS)[SoundName]][]) {
        howls.set(name, new Howl({ src: [src], format: ['wav'], volume, preload: true }));
      }
    })
    .catch((err: unknown) => console.warn('Sounds unavailable', err));
}

window.addEventListener('pointerdown', unlock, true);
window.addEventListener('keydown', unlock, true);

/**
 * Plays a sound effect unless sound is turned off in settings. `rate` speeds it up (and raises its
 * pitch), e.g. 1, 1.12, 1.26 for three stars in a row.
 */
export function playSound(name: SoundName, options: { rate?: number } = {}): void {
  if (!useSettings.getState().sound) return;
  const howl = howls.get(name);
  if (!howl) return;
  const id = howl.play();
  if (options.rate) howl.rate(options.rate, id);
}
