import { achievementsRouter } from '../modules/achievements/router';
import { authRouter } from '../modules/auth/router';
import { chaosRouter } from '../modules/chaos/router';
import { chesscomRouter } from '../modules/chesscom/router';
import { communityRouter } from '../modules/community/router';
import { cosmeticsRouter } from '../modules/cosmetics/router';
import { dailyRouter } from '../modules/daily/router';
import { friendsRouter } from '../modules/friends/router';
import { gamesRouter } from '../modules/games/router';
import { hubRouter } from '../modules/hub/router';
import { learnRouter } from '../modules/learn/router';
import { lobbyRouter } from '../modules/lobby/router';
import { profileRouter } from '../modules/profile/router';
import { ratingRouter } from '../modules/rating/router';
import { reactionsRouter } from '../modules/reactions/router';
import { roomsRouter } from '../modules/rooms/router';
import { maintainRouter, safetyRouter } from '../modules/safety/router';
import { serverRouter } from '../modules/server/router';
import { shareRouter } from '../modules/share/router';
import { tournamentsRouter } from '../modules/tournaments/router';
import { sessionsRouter } from '../sessions/router';
import { router } from './init';

/** Every API procedure. Modules add one line here for their router. */
export const appRouter = router({
  auth: authRouter,
  games: gamesRouter,
  rooms: roomsRouter,
  chesscom: chesscomRouter,
  share: shareRouter,
  profile: profileRouter,
  rating: ratingRouter,
  daily: dailyRouter,
  lobby: lobbyRouter,
  sessions: sessionsRouter,
  tournaments: tournamentsRouter,
  learn: learnRouter,
  chaos: chaosRouter,
  reactions: reactionsRouter,
  achievements: achievementsRouter,
  cosmetics: cosmeticsRouter,
  server: serverRouter,
  community: communityRouter,
  hub: hubRouter,
  friends: friendsRouter,
  safety: safetyRouter,
  maintain: maintainRouter,
});

export type AppRouter = typeof appRouter;
