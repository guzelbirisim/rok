import type { Database, Db } from './db/client';
import type { ChessEngine } from './engine/engine';
import { EnginePool } from './engine/pool';
import { type Env, SERVER_ROOT } from './env';
import { modes } from './modes';
import { LoginHandoffs } from './modules/auth/handoff';
import { ChaosQueueService } from './modules/chaos/service';
import { ChesscomService } from './modules/chesscom/service';
import { CoachService } from './modules/coach/service';
import { DailyService } from './modules/daily/service';
import { EndgamesService } from './modules/endgames/service';
import { ExercisesService } from './modules/exercises/service';
import { GamesService } from './modules/games/service';
import { LaunchIntents } from './modules/interactions/launches';
import { LearnService } from './modules/learn/service';
import { LobbyService } from './modules/lobby/service';
import { OpeningsService } from './modules/openings/service';
import { ProfileService } from './modules/profile/service';
import { PuzzlesService } from './modules/puzzles/service';
import { RoomBoardsService } from './modules/rooms/service';
import { SchoolService } from './modules/school/service';
import { ShareService } from './modules/share/service';
import { TelemetryService } from './modules/telemetry/service';
import { openSink } from './modules/telemetry/sink';
import { TournamentService } from './modules/tournaments/service';
import { UsersService } from './modules/users/service';
import { DiscordApi } from './platform/discord';
import { EventBus } from './platform/events';
import { metrics } from './platform/metrics';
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
  /** Mini boards of every live game in a room (Watch all, minis beside your game). */
  roomBoards: RoomBoardsService;
  /** Winner stays: the room's line of Chaos duels. */
  chaosQueue: ChaosQueueService;
  handoffs: LoginHandoffs;
  /** Where Play now! presses in Discord should open the Activity (handed out at sign-in). */
  launches: LaunchIntents;
  learn: LearnService;
  school: SchoolService;
  puzzles: PuzzlesService;
  coach: CoachService;
  openings: OpeningsService;
  endgames: EndgamesService;
  exercises: ExercisesService;
  /** Anonymous client events and the daily aggregates (counts only). */
  telemetry: TelemetryService;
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
  const roomBoards = new RoomBoardsService({ events, sessions, time: systemTime });
  const chaosQueue = new ChaosQueueService({ rooms, events, sessions, time: systemTime });
  metrics.watch({
    rooms: () => rooms.size,
    sessions: () => sessions.liveSessions(),
    engine: () => (engine instanceof EnginePool ? engine.stats() : null),
  });
  const telemetry = new TelemetryService({ db, sink: openSink(env.TELEMETRY_STORE, SERVER_ROOT, systemTime), time: systemTime });
  const learn = new LearnService({ db, analyzedGames: (userId) => coach.analyzedGames(userId) });
  const openings = new OpeningsService({
    db,
    engine,
    games,
    learn,
    events,
    pickPuzzles: (themes, band, n) => puzzles.pick(themes, band, n),
  });
  const puzzles = new PuzzlesService({ db, learn, own: () => coach });
  const coach = new CoachService({
    db,
    engine,
    games,
    events,
    learn,
    puzzles,
    openingOf: (moves, color) => openings.openingOf(moves, color),
  });
  const daily = new DailyService({
    db,
    games,
    users,
    rooms,
    engine,
    discord,
    secret: env.SESSION_SECRET,
    publicUrl: env.PUBLIC_URL,
    interactions: Boolean(env.DISCORD_PUBLIC_KEY),
  });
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
    daily,
    sessions,
    lobby,
    tournaments,
    roomBoards,
    chaosQueue,
    handoffs: new LoginHandoffs(),
    launches: new LaunchIntents(),
    learn,
    school: new SchoolService({ puzzles }),
    puzzles,
    coach,
    openings,
    endgames: new EndgamesService({ db, engine, tablebaseUrl: env.TABLEBASE_URL, publicUrl: env.PUBLIC_URL }),
    exercises: new ExercisesService(),
    telemetry,
    async close() {
      // Tournaments first, so nothing starts new games while sessions settle and checkpoint.
      tournaments.stop();
      lobby.stop();
      roomBoards.stop();
      chaosQueue.stop();
      sessions.stop();
      daily.cards.stop();
      await Promise.all([engine.close(), telemetry.stop()]);
    },
  };
}
