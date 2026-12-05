import {
  openingCourseInput,
  openingQuizInput,
  repertoireAddLineInput,
  repertoireAnswerInput,
  repertoireDismissInput,
  repertoireFromGameInput,
  repertoireRemoveLineInput,
  trapLevelInput,
} from '@rok/shared';
import { authedProcedure, router } from '../../trpc/init';

/** `learn.openings.*`: courses, the course quiz and the opening-trap levels. */
export const openingsRouter = router({
  courses: authedProcedure.query(({ ctx }) => ctx.services.openings.courses(ctx.user.id, ctx.locale)),
  course: authedProcedure
    .input(openingCourseInput)
    .query(({ ctx, input }) => ctx.services.openings.course(ctx.user.id, input.id, ctx.locale)),
  /** One quiz answer; a move is learned after two right answers on different days. */
  quiz: authedProcedure.input(openingQuizInput).mutation(({ ctx, input }) => ctx.services.openings.quiz(ctx.user.id, input)),
  traps: authedProcedure.input(trapLevelInput).query(({ ctx, input }) => ctx.services.openings.trapLevel(input.level, ctx.locale)),
});

/** `learn.repertoire.*`: the player's lines, spaced-repetition reviews and deviation notices. */
export const repertoireRouter = router({
  get: authedProcedure.query(({ ctx }) => ctx.services.openings.repertoire(ctx.user.id, ctx.locale)),
  due: authedProcedure.query(({ ctx }) => ctx.services.openings.due(ctx.user.id, ctx.locale)),
  addLine: authedProcedure
    .input(repertoireAddLineInput)
    .mutation(({ ctx, input }) => ctx.services.openings.addLine(ctx.user.id, input, ctx.locale)),
  removeLine: authedProcedure
    .input(repertoireRemoveLineInput)
    .mutation(({ ctx, input }) => ctx.services.openings.removeLine(ctx.user.id, input.lineId, ctx.locale)),
  /** Recent games to build a line from. */
  games: authedProcedure.query(({ ctx }) => ctx.services.openings.recentGames(ctx.user.id, ctx.locale)),
  /** The book part of a game as a line, with Stockfish's warnings; nothing is saved until addLine. */
  fromGame: authedProcedure
    .input(repertoireFromGameInput)
    .mutation(({ ctx, input }) => ctx.services.openings.fromGame(ctx.user.id, input.gameId, ctx.locale)),
  answer: authedProcedure
    .input(repertoireAnswerInput)
    .mutation(({ ctx, input }) => ctx.services.openings.answer(ctx.user.id, input.epd, input.uci)),
  dismiss: authedProcedure
    .input(repertoireDismissInput)
    .mutation(({ ctx, input }) => ctx.services.openings.dismiss(ctx.user.id, input.noticeId, ctx.locale)),
});
