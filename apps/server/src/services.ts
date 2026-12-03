import type { Database, Db } from './db/client';
import type { ChessEngine } from './engine/engine';
import { EnginePool } from './engine/pool';
import type { Env } from './env';
import { modes } from './modes';
import { LoginHandoffs } from './modules/auth/handoff';
import { ChesscomService } from './modules/chesscom/service';
import { DailyService } from './modules/daily/service';
import { GamesService } from './modules/games/service';
import { LobbyService } from './modules/lobby/service';
import { ProfileService } from './modules/profile/service';
import { ShareService } from './modules/share/service';
import { TournamentService } from './modules/tournaments/service';
import { UsersService } from './modules/users/service';
import { DiscordApi } from './platform/discord';
import { EventBus } from './platform/events';
import { RoomService } from './platform/rooms';
import { SessionTokens } from './platform/tokens';
import { SessionService } from './sessions/service';
import { systemTime } from './sessions/time';

/**
 * The composition root: every long-lived service, built once at startup (and per test).
 * A new module adds its service to this interface and to createServices.
 */
export interface Services {
  env: Env;
  db: Db;
  discord: DiscordApi;
  tokens: SessionTokens;
  events: EventBus;
  rooms: RoomService;
  users: UsersService;
  games: GamesService;
  chesscom: ChesscomService;
  share: ShareService;
  profile: ProfileService;
  engine: ChessEngine;
  daily: DailyService;
  sessions: SessionService;
  lobby: LobbyService;
  tournaments: TournamentService;
  handoffs: LoginHandoffs;
  /** The one shutdown path: stops tournament and session timers (checkpointing live clocks), then the engine. */
  close(): Promise<void>;
}

export interface ServiceOverrides {
  /** Swap the Discord client in tests. */
  discord?: DiscordApi;
  /** How long empty rooms and offline users survive a reconnect (tests use 0). */
  roomGraceMs?: number;
  /** Swap the chess engine in tests. */
  engine?: ChessEngine;
}

export function createServices(env: Env, database: Database, overrides: ServiceOverrides = {}): Services {
  const { db } = database;
  const discord = overrides.discord ?? new DiscordApi(env);
  const events = new EventBus();
  const rooms = new RoomService(discord, events, overrides.roomGraceMs);
  const users = new UsersService(db);
  const games = new GamesService(db);
  const chesscom = new ChesscomService(db, games, { contact: env.CHESSCOM_CONTACT });
  const engine = overrides.engine ?? new EnginePool();
  const sessions = new SessionService({ db, events, rooms, games, modes, time: systemTime, random: Math.random, engine });
  const lobby = new LobbyService({ rooms, events, sessions, time: systemTime });
  const tournaments = new TournamentService({ db, events, rooms, sessions, time: systemTime, random: Math.random });
  return {
    env,
    db,
    discord,
    tokens: new SessionTokens(env.SESSION_SECRET),
    events,
    rooms,
    users,
    games,
    chesscom,
    share: new ShareService({ publicUrl: env.PUBLIC_URL, games, rooms, discord }),
    profile: new ProfileService({ db, users, chesscom }),
    engine,
    daily: new DailyService({ db, games, users, rooms, engine }),
    sessions,
    lobby,
    tournaments,
    handoffs: new LoginHandoffs(),
    async close() {
      // Tournaments first, so nothing starts new games while sessions settle and checkpoint.
      tournaments.stop();
      lobby.stop();
      sessions.stop();
      await engine.close();
    },
  };
}
