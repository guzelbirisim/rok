import type { TelemetryCue } from '@rok/shared';
import type { Howl } from 'howler';
// `?no-inline`: always separate files, so the entry chunk doesn't carry base64 audio.
import blast from '@/assets/sounds/blast.wav?no-inline';
import capture from '@/assets/sounds/capture.wav?no-inline';
import castle from '@/assets/sounds/castle.wav?no-inline';
import check from '@/assets/sounds/check.wav?no-inline';
import click from '@/assets/sounds/click.wav?no-inline';
import crash from '@/assets/sounds/crash.wav?no-inline';
import gameStart from '@/assets/sounds/gameStart.wav?no-inline';
import joined from '@/assets/sounds/joined.wav?no-inline';
import left from '@/assets/sounds/left.wav?no-inline';
import lose from '@/assets/sounds/lose.wav?no-inline';
import lowTime from '@/assets/sounds/lowTime.wav?no-inline';
import move from '@/assets/sounds/move.wav?no-inline';
import notify from '@/assets/sounds/notify.wav?no-inline';
import oops from '@/assets/sounds/oops.wav?no-inline';
import orbital from '@/assets/sounds/orbital.wav?no-inline';
import promote from '@/assets/sounds/promote.wav?no-inline';
import puff from '@/assets/sounds/puff.wav?no-inline';
import reaction from '@/assets/sounds/reaction.wav?no-inline';
import star from '@/assets/sounds/star.wav?no-inline';
import streak from '@/assets/sounds/streak.wav?no-inline';
import tick from '@/assets/sounds/tick.wav?no-inline';
import win from '@/assets/sounds/win.wav?no-inline';
import yourTurn from '@/assets/sounds/yourTurn.wav?no-inline';
import { noteCue } from '@/lib/telemetry/context';
import { type SoundCategory, useSettings } from '@/stores/settings';

interface SoundSpec {
  src: string;
  /** This sound's own level, before the master volume. */
  volume: number;
  /** The kind it belongs to: each kind has its own switch in settings. */
  category: SoundCategory;
  /** Default playback rate, when a sound reuses another's file at a different pitch. */
  rate?: number;
}

const SOUNDS = {
  move: { src: move, volume: 0.8, category: 'moves' },
  capture: { src: capture, volume: 0.9, category: 'moves' },
  check: { src: check, volume: 0.8, category: 'moves' },
  castle: { src: castle, volume: 0.8, category: 'moves' },
  // A taken piece landing on its capture rail.
  clack: { src: click, volume: 0.4, category: 'moves', rate: 0.8 },
  // Captures by what was taken (pawn, knight or bishop, rook, queen), and a promoted piece landing.
  puff: { src: puff, volume: 0.8, category: 'moves' },
  blast: { src: blast, volume: 0.8, category: 'moves' },
  crash: { src: crash, volume: 0.8, category: 'moves' },
  orbital: { src: orbital, volume: 0.75, category: 'moves' },
  promote: { src: promote, volume: 0.6, category: 'moves' },
  // The turn coming back to you: about as loud as a move, so it's heard without startling.
  yourTurn: { src: yourTurn, volume: 0.95, category: 'turn' },
  // Challenges, offers, a game opening for you, tournament news.
  notify: { src: notify, volume: 0.6, category: 'alerts' },
  gameStart: { src: gameStart, volume: 0.6, category: 'alerts' },
  // Your clock dropping under ten seconds, and each of the last seconds of a Chaos timer.
  lowTime: { src: lowTime, volume: 0.65, category: 'alerts' },
  tick: { src: tick, volume: 0.65, category: 'alerts' },
  // Another player taking a seat at your table, or dropping out of your game.
  joined: { src: joined, volume: 0.5, category: 'alerts' },
  left: { src: left, volume: 0.45, category: 'alerts' },
  win: { src: win, volume: 0.7, category: 'results' },
  lose: { src: lose, volume: 0.6, category: 'results' },
  draw: { src: notify, volume: 0.6, category: 'results' },
  // Daily quest stars (one per star, pitch stepping up), streak +1, and a blunder in review.
  star: { src: star, volume: 0.45, category: 'results' },
  streak: { src: streak, volume: 0.45, category: 'results' },
  oops: { src: oops, volume: 0.4, category: 'results' },
  click: { src: click, volume: 0.4, category: 'interface' },
  // Someone else's reaction landing in your game.
  reaction: { src: reaction, volume: 0.5, category: 'reactions' },
} as const satisfies Record<string, SoundSpec>;

export type SoundName = keyof typeof SOUNDS;
// Telemetry names the last sound before a settings change: a new sound must be added to TELEMETRY_CUES (compile error otherwise).
const everySoundIsACue: Exclude<SoundName, TelemetryCue> extends never ? true : false = true;
void everySoundIsACue;

/** What the settings' play button for each kind plays. */
const SAMPLES: Record<SoundCategory, SoundName> = {
  moves: 'move',
  turn: 'yourTurn',
  alerts: 'notify',
  results: 'win',
  interface: 'click',
  reactions: 'reaction',
};

const howls = new Map<SoundName, Howl>();
let loading: Promise<void> | null = null;

/** The master volume (0 to 100) as a gain: squared, so the slider's middle sounds like the middle. */
const gainOf = (volume: number) => (volume / 100) ** 2;

/**
 * Browsers only allow audio after a user gesture, and creating the audio context earlier logs
 * warnings. So howler itself (a separate chunk) and the sounds load on the first tap or key press;
 * anything played before they're ready is skipped. Howler resumes its audio context on the next
 * tap by itself (`autoUnlock`), also inside Discord's iframe.
 */
function load(): Promise<void> {
  loading ??= import('howler')
    .then(({ Howl, Howler }) => {
      // The master volume is howler's global gain, so a change applies at once, even to sounds already playing.
      Howler.volume(gainOf(useSettings.getState().volume));
      useSettings.subscribe((s, prev) => {
        if (s.volume !== prev.volume) Howler.volume(gainOf(s.volume));
      });
      for (const [name, spec] of Object.entries(SOUNDS) as [SoundName, SoundSpec][]) {
        howls.set(name, new Howl({ src: [spec.src], format: ['wav'], volume: spec.volume, rate: spec.rate ?? 1, preload: true }));
      }
    })
    .catch((err: unknown) => console.warn('Sounds unavailable', err));
  return loading;
}

function onFirstGesture(): void {
  window.removeEventListener('pointerdown', onFirstGesture, true);
  window.removeEventListener('keydown', onFirstGesture, true);
  void load();
}

window.addEventListener('pointerdown', onFirstGesture, true);
window.addEventListener('keydown', onFirstGesture, true);

function start(name: SoundName, rate: number | undefined): void {
  const howl = howls.get(name);
  if (!howl) return;
  const id = howl.play();
  if (rate) howl.rate(rate, id);
}

/**
 * Plays a sound effect at the master volume, unless the volume is 0 or its kind is turned off in
 * settings. `rate` speeds it up (and raises its pitch), e.g. 1, 1.12, 1.26 for three stars in a row.
 */
export function playSound(name: SoundName, options: { rate?: number } = {}): void {
  const { volume, mutedSounds } = useSettings.getState();
  if (volume === 0 || mutedSounds.includes(SOUNDS[name].category)) return;
  if (howls.has(name)) noteCue(name);
  start(name, options.rate);
}

/** Plays a sample of one kind for the settings, even while that kind is off; waits for the sounds if this tap is the first. */
export function previewSound(category: SoundCategory): void {
  if (useSettings.getState().volume === 0) return;
  void load().then(() => start(SAMPLES[category], undefined));
}
