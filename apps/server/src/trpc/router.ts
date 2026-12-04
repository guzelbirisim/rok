import { authRouter } from '../modules/auth/router';
import { chaosRouter } from '../modules/chaos/router';
import { chesscomRouter } from '../modules/chesscom/router';
import { dailyRouter } from '../modules/daily/router';
import { gamesRouter } from '../modules/games/router';
import { learnRouter } from '../modules/learn/router';
import { lobbyRouter } from '../modules/lobby/router';
import { profileRouter } from '../modules/profile/router';
import { roomsRouter } from '../modules/rooms/router';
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
  daily: dailyRouter,
  lobby: lobbyRouter,
  sessions: sessionsRouter,
  tournaments: tournamentsRouter,
  learn: learnRouter,
  chaos: chaosRouter,
});

export type AppRouter = typeof appRouter;
