import type { MessageDescriptor } from '@lingui/core';
import { msg, plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { CourseSummary, OpeningColor } from '@rok/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Layers } from 'lucide-react';
import { useLearnSummary } from '@/app/shell/learnSummary';
import { LoadError } from '@/features/games/LoadError';
import { useTRPC } from '@/lib/trpc';
import { useIsCompact } from '@/stores/layout';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { HrefLink } from '@/ui/kit/HrefLink';
import { IconBadge } from '@/ui/kit/IconBadge';
import { Term } from '@/ui/kit/InfoHint';
import { Meter } from '@/ui/kit/Meter';
import { Panel } from '@/ui/kit/Panel';
import { Stars } from '@/ui/kit/Stars';
import { Skeleton } from '@/ui/skeleton';
import { CompactLearnLine } from './CompactLearnLine';

const COLORS: { color: OpeningColor; title: MessageDescriptor }[] = [
  { color: 'white', title: msg`As White` },
  { color: 'black', title: msg`As Black` },
];

/** `/learn/openings`: the ten courses by color, and the way into the repertoire. */
export function OpeningsPage() {
  const { t } = useLingui();
  const trpc = useTRPC();
  const courses = useQuery(trpc.learn.openings.courses.queryOptions());
  const repertoire = useQuery(trpc.learn.repertoire.get.queryOptions());
  useLearnSummary(t`Openings`);
  const compact = useIsCompact();
  const due = repertoire.data?.dueCount ?? 0;
  const lines = repertoire.data?.lines.length ?? 0;
  const toReview = t`${plural(due, { one: '# position to review today', other: '# positions to review today' })}`;
  if (compact) return <CompactLearnLine eyebrow={t`Openings`} text={toReview} />;

  return (
    <div className="flex flex-col gap-3 pt-1">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="arcade-label text-sm text-accent">
            <Trans>Learn · Practice</Trans>
          </span>
          <h1 className="arcade-title text-[28px] leading-[0.95] md:text-[38px] [@media(max-height:639px)]:text-[30px]">
            <Trans>Openings</Trans>
          </h1>
        </div>
        <Button asChild variant="secondary" size="sm">
          <HrefLink href="/learn/practice">
            <ArrowLeft /> <Trans>Practice</Trans>
          </HrefLink>
        </Button>
      </div>

      <Panel className="flex flex-wrap items-center gap-3 p-3.5">
        <IconBadge icon={<Layers />} tint="orange" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="arcade-label text-base">
            <Trans>
              Your <Term id="repertoire">repertoire</Term>
            </Trans>
          </span>
          <span className="text-[13px] font-bold text-muted-foreground">
            {repertoire.data
              ? lines === 0
                ? t`Add a course or a line from your games, then review a few positions a day.`
                : `${t`${plural(lines, { one: '# line', other: '# lines' })}`}, ${toReview}.`
              : t`Loading…`}
          </span>
        </span>
        <Button asChild>
          <HrefLink href="/learn/repertoire">
            <Trans context="button">Open</Trans> <ArrowRight />
          </HrefLink>
        </Button>
      </Panel>

      {courses.isPending ? (
        <Skeleton className="h-80 rounded-3xl" />
      ) : courses.isError ? (
        <LoadError error={courses.error} notFoundTitle={t`Openings not found`} onRetry={() => void courses.refetch()} />
      ) : (
        COLORS.map(({ color, title }) => (
          <section key={color} className="flex flex-col gap-2">
            <h2 className="arcade-label text-sm text-accent">{t(title)}</h2>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {courses.data
                .filter((c) => c.color === color)
                .map((c) => (
                  <li key={c.id}>
                    <CourseCard course={c} />
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function CourseCard({ course }: { course: CourseSummary }) {
  const { t } = useLingui();
  const { learned, ownMoves: total } = course;
  const label = t`${learned} of ${total} moves learned`;
  return (
    <HrefLink
      href={`/learn/openings/${course.id}`}
      className="arcade-panel press-3d flex h-full flex-col gap-2 p-3.5 outline-none focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      <span className="flex items-start justify-between gap-2">
        <span className="arcade-label text-base leading-tight">{course.title}</span>
        <Stars value={course.stars} size="sm" />
      </span>
      <span className="text-xs font-extrabold text-accent">{course.start}</span>
      <span className="text-[13px] leading-snug font-bold text-muted-foreground">{course.summary}</span>
      <span className="mt-auto flex items-center gap-2 pt-1">
        <Meter value={course.learned} max={course.ownMoves} label={label} size="sm" className="flex-1" />
        <span className="shrink-0 text-xs font-extrabold text-muted-foreground">
          {course.learned}/{course.ownMoves}
        </span>
      </span>
      {course.inRepertoire && (
        <Chip tint="primary">
          <Trans>In your repertoire</Trans>
        </Chip>
      )}
    </HrefLink>
  );
}
