import { levelPassed } from '@rok/rules';
import { bucket, type ExerciseSet, type ExerciseSkill, levelStars, PERCENT_EDGES, skillItemId } from '@rok/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { track } from '@/lib/telemetry';
import { useTRPC } from '@/lib/trpc';

export interface LevelOutcome {
  score: number;
  total: number;
  stars: number;
  passed: boolean;
}

export interface ExerciseLevel<S extends ExerciseSkill> {
  query: { isError: boolean; error: unknown; refetch: () => unknown };
  /** The set, once loaded (undefined while a fresh one loads). */
  data: Extract<ExerciseSet, { skill: S }> | undefined;
  /** Changes with every fresh set, to remount the screen's state. */
  round: number;
  outcome: LevelOutcome | null;
  /** Grades and records the attempt. */
  finish: (score: number, total: number, exercise?: string) => void;
  /** Draws a fresh set. */
  retry: () => void;
}
/**
 * One attempt at a skill level: loads its exercise set, pins `?level=` in the URL (so the screen stays on
 * this level once the result moves the skill's next level on), and records the result through `learn.record`.
 * `retry` draws a fresh set.
 */
export function useExerciseLevel<S extends ExerciseSkill>(skill: S, level: number): ExerciseLevel<S> {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [outcome, setOutcome] = useState<LevelOutcome | null>(null);
  const started = useRef(Date.now());

  useEffect(() => {
    void navigate({ to: '.', search: { level }, replace: true });
  }, [navigate, level]);

  const set = useQuery({
    ...trpc.learn.exercises.next.queryOptions({ skill, level }),
    // A fresh draw per attempt (`retry` refetches); keep it stable while playing.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const record = useMutation(
    trpc.learn.record.mutationOptions({
      onSuccess: (data) => queryClient.setQueryData(trpc.learn.overview.queryKey(), data),
    }),
  );

  function finish(score: number, total: number, exercise?: string) {
    const passed = levelPassed(score, total);
    const stars = levelStars(score, total);
    setOutcome({ score, total, stars, passed });
    track('exercise', { skill, level, passed, score: bucket(total > 0 ? (score / total) * 100 : 0, PERCENT_EDGES) });
    record.mutate({
      item: skillItemId(skill, level),
      exercise,
      outcome: passed ? 'pass' : 'fail',
      score,
      total,
      stars: passed ? stars : undefined,
      ms: Math.min(Date.now() - started.current, 24 * 60 * 60_000),
    });
  }

  function retry() {
    setOutcome(null);
    started.current = Date.now();
    void set.refetch();
  }

  // The server answers with the set for `skill`; TypeScript can't narrow a union by a generic.
  const data = set.data?.skill === skill ? (set.data as Extract<ExerciseSet, { skill: S }>) : undefined;
  return {
    query: set,
    data: set.isFetching ? undefined : data,
    /** Changes with every fresh set, to remount the screen's state. */
    round: set.dataUpdatedAt,
    outcome,
    finish,
    retry,
  };
}
