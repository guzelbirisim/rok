import { createHmac } from 'node:crypto';
import type {
  ChesscomGamesPage,
  ChesscomImportInput,
  ChesscomImportResult,
  ChesscomLink,
  ChesscomLinkStatus,
  ChesscomMonth,
  ChesscomMonthInput,
  ChesscomPendingLink,
  ChesscomPlayer,
} from '@rok/shared';
import { and, eq, or } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { UserError } from '../../i18n';
import { proxiedImageType } from '../../platform/security-headers';
import type { GamesService, NewGameRecord } from '../games/service';
import { ChesscomClient, type FetchFn } from './client';
import { displayName, isImportable, toGameSummary, toImportedGame, toPlayer } from './mapping';
import { chesscomImports, chesscomLinks } from './schema';

// 32 letters, so each byte of the HMAC maps onto one evenly.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Any Rok link code, ours or an older one, as it may sit in a Location field. */
const ANY_CODE = /rok-[A-Z2-9]{4}/i;
// Avatars are only fetched from chess.com's own image hosts.
const AVATAR_HOST = /(^|\.)chesscomfiles\.com$|(^|\.)chess\.com$/;

/** A key used only for link codes, derived from the session secret. */
export function linkCodeKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('chesscom-link').digest();
}

/**
 * The code that proves `userId` owns the chess.com account `username`. It depends only on the two and the
 * server secret, so a code someone saved on chess.com stays right across restarts and deploys.
 */
export function linkCode(key: Buffer, userId: string, username: string): string {
  const mac = createHmac('sha256', key).update(`${userId}:${username.toLowerCase()}`).digest();
  let code = 'rok-';
  for (let i = 0; i < 4; i++) code += CODE_ALPHABET[mac[i]! % CODE_ALPHABET.length];
  return code;
}

export interface ChesscomServiceOptions {
  contact: string;
  /** Server secret the link codes are derived from. */
  secret: string;
  fetch?: FetchFn;
  now?: () => number;
}

/** chess.com accounts (linking by a code in the profile Location), stats lookups and game imports. */
export class ChesscomService {
  private readonly db: Db;
  private readonly games: GamesService;
  private readonly client: ChesscomClient;
  private readonly now: () => number;
  private readonly codeKey: Buffer;
  /**
   * userId → the account they last started linking, so Settings can show the steps again after a reload.
   * Only a convenience: the code never changes, and the client verifies by username.
   */
  private readonly pending = new Map<string, ChesscomPendingLink>();
  /** userId → bumped by unlinking or starting another account, which makes a check already on its way stale. */
  private readonly epochs = new Map<string, number>();

  constructor(db: Db, games: GamesService, opts: ChesscomServiceOptions) {
    this.db = db;
    this.games = games;
    this.now = opts.now ?? (() => Date.now());
    this.codeKey = linkCodeKey(opts.secret);
    this.client = new ChesscomClient({ contact: opts.contact, fetch: opts.fetch, now: this.now });
  }

  getLink(userId: string): ChesscomLink | null {
    const row = this.db.select().from(chesscomLinks).where(eq(chesscomLinks.userId, userId)).get();
    return row ? { username: row.username, linkedAt: row.linkedAt } : null;
  }

  linkStatus(userId: string): ChesscomLinkStatus {
    return { linked: this.getLink(userId), pending: this.pending.get(userId) ?? null };
  }

  async linkStart(userId: string, username: string): Promise<ChesscomPendingLink> {
    const name = displayName(await this.client.profile(username));
    const current = this.pending.get(userId);
    if (current && current.username.toLowerCase() !== name.toLowerCase()) this.bumpEpoch(userId);
    const link = { username: name, code: linkCode(this.codeKey, userId, name) };
    this.pending.set(userId, link);
    return link;
  }

  /**
   * Links `username` once its code shows up in the chess.com Location. Without a username (a client from the
   * previous release) it checks the account this server last saw the user start linking.
   */
  async linkVerify(userId: string, username?: string): Promise<ChesscomLink> {
    const target = username ?? this.pending.get(userId)?.username;
    if (!target) throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Start linking first to get a code.');
    const epoch = this.epoch(userId);
    const profile = await this.client.profile(target, { fresh: true });
    const name = displayName(profile);
    const code = linkCode(this.codeKey, userId, name);
    const location = profile.location?.toUpperCase() ?? '';
    // chess.com's public API shows a saved Location only after a few minutes (about 7 measured on 10 Dec 2026),
    // so both messages say so, and the web keeps checking.
    if (!location.includes(code.toUpperCase())) {
      const found = ANY_CODE.exec(location)?.[0];
      if (found) {
        const older = `rok-${found.slice(4)}`;
        throw new UserError(
          'CONFLICT',
          /*i18n*/ "chess.com still shows {older} in your Location. Put {code} there instead. If you just saved it, chess.com takes a few minutes to show it, and we'll keep checking.",
          { older, code },
        );
      }
      throw new UserError(
        'CONFLICT',
        /*i18n*/ "We can't see {code} in the Location of {username} on chess.com yet. If you just saved it, chess.com takes a few minutes to show it, and we'll keep checking.",
        { code, username: name },
      );
    }
    // chess.com answered after a wait: the user may have unlinked or moved on to another account meanwhile.
    if (this.epoch(userId) !== epoch) {
      throw new UserError('PRECONDITION_FAILED', /*i18n*/ 'Your code changed while we checked. Try again with the latest code.');
    }
    this.pending.delete(userId);
    return this.saveLink(userId, name);
  }

  unlink(userId: string): void {
    this.pending.delete(userId);
    this.bumpEpoch(userId);
    this.db.delete(chesscomLinks).where(eq(chesscomLinks.userId, userId)).run();
  }

  async player(username: string): Promise<ChesscomPlayer> {
    const profile = await this.client.profile(username);
    return toPlayer(profile, await this.client.stats(username));
  }

  archives(username: string): Promise<ChesscomMonth[]> {
    return this.client.archives(username);
  }

  /** One month of a player's games, newest first, marked with what `viewerId` already imported. */
  async monthGames(viewerId: string | null, input: ChesscomMonthInput): Promise<ChesscomGamesPage> {
    this.assertPastMonth(input);
    const raw = await this.client.monthGames(input.username, input.year, input.month);
    const imported = viewerId ? this.importedIds(viewerId) : new Map<string, string>();
    const games = raw.map((g) => toGameSummary(g, imported.get(g.url) ?? null)).sort((a, b) => b.endedAt - a.endedAt);
    return { year: input.year, month: input.month, games };
  }

  /** Stores a chess.com game for `userId`; importing the same game again returns the first copy. */
  async importGame(userId: string, input: ChesscomImportInput): Promise<ChesscomImportResult> {
    this.assertPastMonth(input);
    const before = this.importedId(userId, input.url);
    if (before) return { id: before, existing: true };

    const raw = (await this.client.monthGames(input.username, input.year, input.month)).find((g) => g.url === input.url);
    if (!raw) throw new UserError('NOT_FOUND', /*i18n*/ "That game isn't in this player's games for that month");
    if (!isImportable(raw)) throw new UserError('BAD_REQUEST', /*i18n*/ 'Only standard chess games can be imported');
    let record: NewGameRecord;
    try {
      record = toImportedGame(raw, userId);
    } catch {
      throw new UserError('UNPROCESSABLE_CONTENT', /*i18n*/ "Couldn't read the moves of this game");
    }
    // A parallel import may have finished while chess.com answered; from here on everything is synchronous.
    const raced = this.importedId(userId, input.url);
    if (raced) return { id: raced, existing: true };
    const { id } = this.games.record(record);
    this.db.insert(chesscomImports).values({ userId, url: input.url, gameId: id, createdAt: this.now() }).run();
    return { id, existing: false };
  }

  /** Avatar image of a player (png, jpeg, gif or webp), only from chess.com's own hosts; null when there is none. */
  async avatar(username: string): Promise<Response | null> {
    const { avatar } = await this.client.profile(username);
    const host = avatar ? URL.parse(avatar)?.hostname : undefined;
    if (!avatar || !host || !AVATAR_HOST.test(host)) return null;
    const res = await this.client.image(avatar);
    return res?.body && proxiedImageType(res.headers.get('content-type')) ? res : null;
  }

  /** Whoever proves they own a chess.com account takes it over from any earlier link. */
  private saveLink(userId: string, username: string): ChesscomLink {
    const usernameKey = username.toLowerCase();
    const linkedAt = this.now();
    this.db.transaction((tx) => {
      tx.delete(chesscomLinks)
        .where(or(eq(chesscomLinks.userId, userId), eq(chesscomLinks.usernameKey, usernameKey)))
        .run();
      tx.insert(chesscomLinks).values({ userId, username, usernameKey, linkedAt }).run();
    });
    return { username, linkedAt };
  }

  private epoch(userId: string): number {
    return this.epochs.get(userId) ?? 0;
  }

  private bumpEpoch(userId: string): void {
    this.epochs.set(userId, this.epoch(userId) + 1);
  }

  private importedId(userId: string, url: string): string | null {
    const row = this.db
      .select({ gameId: chesscomImports.gameId })
      .from(chesscomImports)
      .where(and(eq(chesscomImports.userId, userId), eq(chesscomImports.url, url)))
      .get();
    return row?.gameId ?? null;
  }

  private importedIds(userId: string): Map<string, string> {
    const rows = this.db
      .select({ url: chesscomImports.url, gameId: chesscomImports.gameId })
      .from(chesscomImports)
      .where(eq(chesscomImports.userId, userId))
      .all();
    return new Map(rows.map((r) => [r.url, r.gameId]));
  }

  private assertPastMonth({ year, month }: { year: number; month: number }): void {
    const d = new Date(this.now());
    if (year * 12 + month > d.getUTCFullYear() * 12 + d.getUTCMonth() + 1) {
      throw new UserError('BAD_REQUEST', /*i18n*/ "That month hasn't happened yet");
    }
  }
}
