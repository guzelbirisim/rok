import { Trans, useLingui } from '@lingui/react/macro';
import type { LearnOverview, LearnTarget, UnitProgressView } from '@rok/shared';
import { ArrowRight } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { HrefLink } from '@/ui/kit/HrefLink';
import { Panel } from '@/ui/kit/Panel';
import { ContinueButton, LearnHome } from './LearnHome';
import { upNextText } from './links';
import { UnitNode } from './UnitNode';
import { UnitSheet } from './UnitSheet';

// Node centers on the map, as fractions of its width and height (canvas screen 01, lifted to leave room for labels).
const SPOTS = [
  { x: 0.087, y: 0.66 },
  { x: 0.243, y: 0.42 },
  { x: 0.398, y: 0.6 },
  { x: 0.554, y: 0.34 },
  { x: 0.71, y: 0.42 },
  { x: 0.857, y: 0.22 },
] as const;

/** Chess School: the winding map on wide screens, a vertical path with a sticky Continue on phones. */
export function SchoolPage() {
  const { t } = useLingui();
  const [open, setOpen] = useState<UnitProgressView | null>(null);
  return (
    <LearnHome
      tab="school"
      title={t`Chess school`}
      actions={(o) => (
        <>
          <StarTotal overview={o} />
          <ContinueButton overview={o} className="max-md:hidden" />
        </>
      )}
    >
      {(o) => (
        <>
          <SkipAhead overview={o} />
          <SchoolMap overview={o} onOpen={setOpen} />
          <SchoolPath overview={o} onOpen={setOpen} />
          <UnitSheet unit={open} onClose={() => setOpen(null)} />
        </>
      )}
    </LearnHome>
  );
}

function StarTotal({ overview }: { overview: LearnOverview }) {
  const { t } = useLingui();
  const { stars, maxStars } = overview.school;
  return (
    <Panel className="flex items-center gap-2 px-3.5 py-2" role="img" aria-label={t`${stars} of ${maxStars} stars`}>
      <svg viewBox="0 0 24 24" aria-hidden className="size-5">
        <path
          d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z"
          fill="var(--star)"
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      </svg>
      <span className="arcade-label text-base">
        <Trans>
          {stars} of {maxStars}
        </Trans>
      </span>
    </Panel>
  );
}

function SchoolMap({ overview, onOpen }: { overview: LearnOverview; onOpen: (u: UnitProgressView) => void }) {
  const { t } = useLingui();
  const units = overview.school.units;
  const next = overview.next;
  return (
    <section
      className="relative h-[min(560px,calc(100dvh-var(--shell-top)-var(--shell-bottom)-6.5rem))] min-h-[300px] overflow-hidden rounded-3xl border-4 border-ink bg-card [--node:92px] max-md:hidden [@media(max-height:639px)]:[--node:68px]"
      aria-label={t`School map`}
    >
      <svg aria-hidden className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        {SPOTS.slice(1).map((to, i) => {
          const from = SPOTS[i] as (typeof SPOTS)[number];
          // Lime once the unit it leaves from is finished: the path shows how far you got, not what you may open.
          const done = units[i]?.state === 'done';
          return (
            <line
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed path segments
              key={i}
              x1={from.x * 100}
              y1={from.y * 100}
              x2={to.x * 100}
              y2={to.y * 100}
              stroke={done ? 'var(--primary)' : 'var(--surface-3)'}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={done ? undefined : '2 18'}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
      {units.map((unit, i) => {
        const spot = SPOTS[i] ?? SPOTS[0];
        return (
          <UnitNode
            key={unit.id}
            unit={unit}
            onOpen={onOpen}
            className="absolute"
            style={
              {
                left: `calc(${spot.x * 100}% - var(--node) / 2)`,
                top: `calc(${spot.y * 100}% - var(--node) / 2)`,
              } as CSSProperties
            }
          />
        );
      })}
      {next?.kind === 'lesson' && <UpNext target={next} className="absolute right-5 bottom-5 w-[290px]" />}
    </section>
  );
}

function UpNext({ target, className }: { target: Extract<LearnTarget, { kind: 'lesson' }>; className?: string }) {
  const { i18n } = useLingui();
  return (
    <Panel className={`flex flex-col gap-1.5 p-3.5 ${className ?? ''}`}>
      <span className="arcade-label text-xs text-accent">
        <Trans>Up next</Trans>
      </span>
      <span className="arcade-label text-base">{target.title}</span>
      <span className="text-[13px] font-bold text-muted-foreground [@media(max-height:639px)]:line-clamp-1">
        {i18n._(upNextText(target))}
      </span>
    </Panel>
  );
}

/** Phones: the same path top to bottom, nodes alternating left and right, Continue pinned above the tab bar. */
function SchoolPath({ overview, onOpen }: { overview: LearnOverview; onOpen: (u: UnitProgressView) => void }) {
  return (
    <div className="flex flex-col md:hidden">
      <ol className="flex flex-col gap-6 px-2 pt-2 pb-4 [--node:80px]">
        {overview.school.units.map((unit, i) => (
          <li key={unit.id} className={i % 2 === 1 ? 'pl-[min(100px,25vw)]' : undefined}>
            <UnitNode unit={unit} onOpen={onOpen} labelSide="right" />
          </li>
        ))}
      </ol>
      {overview.next && (
        <div className="sticky bottom-(--shell-bottom) z-10 -mx-1 pt-2 pb-3">
          <ContinueButton overview={overview} className="w-full" />
        </div>
      )}
    </div>
  );
}

/** The optional placement check, for players who already know the basics. Gone once passed or the school is finished. */
function SkipAhead({ overview }: { overview: LearnOverview }) {
  if (overview.advanced.placementPassed || overview.school.finished) return null;
  return (
    <HrefLink
      href="/learn/placement"
      className="flex items-center gap-1.5 self-start rounded-lg text-sm font-extrabold text-accent outline-none hover:underline focus-visible:ring-4 focus-visible:ring-ring/60"
    >
      <Trans>Know the basics? Take a quick check to skip ahead</Trans> <ArrowRight className="size-4" aria-hidden />
    </HrefLink>
  );
}
