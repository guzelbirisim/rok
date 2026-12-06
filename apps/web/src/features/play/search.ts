import type { ModeId } from '@rok/shared';

/** /play?mode=bughouse&room=ab12cd */
export interface PlaySearch {
  mode?: string;
  room?: string;
}

/** Route `validateSearch`: keeps short string params, drops anything else. */
export function parsePlaySearch(search: Record<string, unknown>): PlaySearch {
  const text = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 32 ? v : undefined);
  const parsed: PlaySearch = {};
  const mode = text(search.mode);
  const room = text(search.room);
  if (mode) parsed.mode = mode;
  if (room) parsed.room = room;
  return parsed;
}

const ROOM_CODE = /^[A-Za-z0-9]{4,16}$/;
// No look-alikes (0/O, 1/l/I), lowercase only, so codes are easy to read out loud.
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/** A room code typed or pasted by a person: trims, accepts full invite links, rejects anything invalid. */
export function parseRoomCode(input: string): string | null {
  const trimmed = input.trim();
  let candidate = trimmed;
  try {
    const url = new URL(trimmed);
    candidate = url.searchParams.get('room') ?? '';
  } catch {
    // Not a URL: treat it as the code itself.
  }
  return ROOM_CODE.test(candidate) ? candidate.toLowerCase() : null;
}

const ROOM_CODE_LENGTH = 10;
/** Largest multiple of the alphabet size below 256: bytes from it up are skipped, so every letter is equally likely. */
const UNBIASED_BYTES = 256 - (256 % CODE_ALPHABET.length);

/**
 * A fresh 10-letter room code from the crypto random source: the code is all that guards a website room,
 * so it must not be guessable. Older, shorter codes stay valid (`parseRoomCode`).
 */
export function randomRoomCode(randomBytes: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  let code = '';
  while (code.length < ROOM_CODE_LENGTH) {
    for (const byte of randomBytes(ROOM_CODE_LENGTH)) {
      if (byte < UNBIASED_BYTES && code.length < ROOM_CODE_LENGTH) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    }
  }
  return code;
}

/** Invite link that opens /play in the room. */
export function inviteLink(origin: string, code: string): string {
  return `${origin}/play?room=${encodeURIComponent(code)}`;
}

/** The mode to preselect: the requested one if this app knows it, otherwise `fallback`. */
export function pickMode(requested: string | undefined, known: (id: string) => id is ModeId, fallback: ModeId): ModeId {
  return requested && known(requested) ? requested : fallback;
}
