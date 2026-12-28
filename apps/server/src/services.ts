import type { Database, Db } from './db/client';
import type { ChessEngine } from './engine/engine';
import { EnginePool } from './engine/pool';
import { type Env, SERVER_ROOT } from './env';
import { modes } from './modes';
import { AchievementsService } from './modules/achievements/service';
import { ReleaseAnnouncer } from './modules/announcements/service';
import { LoginHandoffs } from './modules/auth/handoff';
import { ChaosQueueService } from './modules/chaos/service';
import { ChesscomService } from './modules/chesscom/service';
import { CoachService } from './modules/coach/service';
import { CommunitiesService } from './modules/communities/service';
import { CommunityMembershipService } from './modules/community/service';
import { CosmeticsService } from './modules/cosmetics/service';
import { DailyService } from './modules/daily/service';
import { EndgamesService } from './modules/endgames/service';
import { ExercisesService } from './modules/exercises/service';
import { GamesService } from './modules/games/service';
import { LaunchIntents } from './modules/interactions/launches';
import { CommunityPlays } from './modules/interactions/plays';
import { LearnService } from './modules/learn/service';
import { LobbyService } from './modules/lobby/service';
import { OpeningsService } from './modules/openings/service';
import { ProfileService } from './modules/profile/service';
import { PuzzlesService } from './modules/puzzles/service';
import { LadderService } from './modules/rating/ladder';
import { RatingService } from './modules/rating/service';
import { ReactionService } from './modules/reactions/service';
import { RoomBoardsService } from './modules/rooms/service';
import { SchoolService } from './modules/school/service';
import { ShareService } from './modules/share/service';
import { TelemetryService } from './modules/telemetry/service';
import { openSink } from './modules/telemetry/sink';
import { TournamentService } from './modules/tournaments/service';
import { UsersService } from './modules/users/service';
import { DeployState } from './platform/deploy';
import { DiscordApi } from './platform/discord';
import { EventBus } from './platform/events';
import { Limits } from './platform/limits';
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
  /** Rate limits (token buckets per user or address) and socket counts. */
  limits: Limits;
  events: EventBus;
  rooms: RoomService;
  /** Build version, drain for deploys, and the restart announcement. */
  deploy: DeployState;
  users: UsersService;
  games: GamesService;
  chesscom: ChesscomService;
  share: ShareService;
  profile: ProfileService;
  /** The estimated rating on your own You page. */
  rating: RatingService;
  /** Public ratings from rated games, per speed. */
  ladder: LadderService;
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
  /** What each Discord community plays, for the daily report. */
  plays: CommunityPlays;
  /** Discord servers, group DMs and DMs Rok is used in, with server names and counts (owner's view). */
  communities: CommunitiesService;
  /** Whether a player is in the official Rok server (the website's invite card), cached in memory. */
  community: CommunityMembershipService;
  /** Posts new releases' What's new notes to the community server's #announcements (ANNOUNCE_RELEASES). */
  announcements: ReleaseAnnouncer;
  learn: LearnService;
  school: SchoolService;
  puzzles: PuzzlesService;
  coach: CoachService;
  openings: OpeningsService;
  endgames: EndgamesService;
  exercises: ExercisesService;
  /** Emoji reactions in live games: relayed to the game's watchers, never stored. */
  reactions: ReactionService;
  /** Unlocks achievements from games, Learn, the Daily quest and tournaments. */
  achievements: AchievementsService;
  /** Owned (free and achievement) and equipped piece sets and boards. */
  cosmetics: CosmeticsService;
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
  /** Shortest gap between two snapshots of a room by its size (tests use none). */
  roomThrottleMs?: (members: number) => number;
  /** Swap the chess engine in tests. */
  engine?: ChessEngine;
}

export function createServices(env: Env, database: Database, overrides: ServiceOverrides = {}): Services {
  const { db } = database;
  const discord = overrides.discord ?? new DiscordApi(env);
  const events = new EventBus();
  const deploy = new DeployState({ events, time: systemTime, version: env.ROK_VERSION || 'dev' });
  const rooms = new RoomService(discord, events, deploy, overrides.roomGraceMs, overrides.roomThrottleMs);
  const users = new UsersService(db);
  const games = new GamesService(db);
  const chesscom = new ChesscomService(db, games, { contact: env.CHESSCOM_CONTACT, secret: env.SESSION_SECRET });
  const engine = overrides.engine ?? new EnginePool();
  const sessions = new SessionService({ db, events, rooms, games, modes, time: systemTime, random: Math.random, engine, deploy });
  const lobby = new LobbyService({ rooms, events, sessions, time: systemTime });
  const tournaments = new TournamentService({ db, events, rooms, sessions, time: systemTime, random: Math.random });
  const roomBoards = new RoomBoardsService({ events, rooms, sessions, time: systemTime });
  const chaosQueue = new ChaosQueueService({ rooms, events, sessions, time: systemTime });
  const plays = new CommunityPlays({ db, events, rooms, users, time: systemTime });
  const communities = new CommunitiesService({ db, discord, time: systemTime });
  const announcements = new ReleaseAnnouncer({
    db,
    discord,
    time: systemTime,
    mode: env.ANNOUNCE_RELEASES === '1' ? 'post' : env.ANNOUNCE_RELEASES === 'dry-run' ? 'dry-run' : 'off',
    siteUrl: env.PUBLIC_URL,
  });
  metrics.watch({
    rooms: () => rooms.size,
    largestRoom: () => rooms.largest(),
    sessions: () => sessions.liveSessions(),
    engine: () => (engine instanceof EnginePool ? engine.stats() : null),
    draining: () => deploy.draining !== null,
    communities: () => communities.counts(),
  });
  const telemetry = new TelemetryService({ db, sink: openSink(env.TELEMETRY_STORE, SERVER_ROOT, systemTime), time: systemTime });
  const learn = new LearnService({ db, events, analyzedGames: (userId) => coach.analyzedGames(userId) });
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
    events,
    plays,
    buttons: env.DISCORD_PUBLIC_KEY !== undefined,
    siteUrl: env.PUBLIC_URL,
    secret: env.SESSION_SECRET,
  });
  const achievements = new AchievementsService({ db, events, modes, time: systemTime, learn, daily, games, tournaments });
  const cosmetics = new CosmeticsService({ db, time: systemTime, achievements });
  const limits = new Limits(systemTime);
  return {
    env,
    db,
    discord,
    tokens: new SessionTokens(env.SESSION_SECRET),
    limits,
    events,
    deploy,
    rooms,
    users,
    games,
    chesscom,
    share: new ShareService({ publicUrl: env.PUBLIC_URL, games, discord }),
    profile: new ProfileService({ db, users, chesscom }),
    rating: new RatingService({ db, learn }),
    ladder: new LadderService({ db, events, games, users, rooms }),
    engine,
    daily,
    sessions,
    lobby,
    tournaments,
    roomBoards,
    chaosQueue,
    handoffs: new LoginHandoffs(),
    launches: new LaunchIntents(),
    plays,
    communities,
    community: new CommunityMembershipService({ discord, time: systemTime }),
    announcements,
    learn,
    school: new SchoolService({ puzzles }),
    puzzles,
    coach,
    openings,
    endgames: new EndgamesService({ db, engine, tablebaseUrl: env.TABLEBASE_URL, publicUrl: env.PUBLIC_URL, limits }),
    exercises: new ExercisesService(),
    reactions: new ReactionService({
      events,
      time: systemTime,
      seating: (id, user) => {
        const view = sessions.view(id, user);
        const players = new Set(view.seats.flatMap((seat) => (seat.user ? [seat.user.id] : []))).size;
        return { seatId: view.yourSeats[0] ?? null, players, roomId: view.roomId };
      },
      inRoom: (roomId, userId) => rooms.isMember(roomId, userId),
      ownsPack: (userId, pack) => cosmetics.owns(userId, pack),
    }),
    telemetry,
    achievements,
    cosmetics,
    async close() {
      // Tournaments first, so nothing starts new games while sessions settle and checkpoint.
      tournaments.stop();
      lobby.stop();
      roomBoards.stop();
      chaosQueue.stop();
      sessions.stop();
      daily.stop();
      plays.stop();
      communities.stop();
      achievements.stop();
      deploy.stop();
      await Promise.all([engine.close(), telemetry.stop()]);
    },
  };
}
