import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { SURVEYS, type SurveyChoice, type SurveyId, type SurveyMoment } from '@rok/shared';
import { ChevronDownIcon, XIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useRoom } from '@/features/room/RoomProvider';
import { localStore } from '@/lib/storage';
import { track } from '@/lib/telemetry';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/utils';
import { useIsCompact } from '@/stores/layout';
import { useSettings } from '@/stores/settings';
import { Button } from '@/ui/button';
import { pickSurvey, surveyClock } from './surveys';

/** Each survey's question and answers; a survey added to the registry fails to compile until it has them. */
const COPY: { [S in SurveyId]: { question: MessageDescriptor; choices: Record<SurveyChoice<S>, MessageDescriptor> } } = {
  gameFeel: {
    question: msg`How did that game feel?`,
    choices: {
      great: msg`Great`,
      ok: msg({ message: 'OK', context: 'survey answer: the game was fine' }),
      confusing: msg`Confusing`,
      slow: msg`Too slow`,
    },
  },
};

const clock = surveyClock(localStore);
/** The survey on screen and what it's about, so it survives the slot remounting (a layout switch). */
let open: { survey: SurveyId; occasion: string } | null = null;

export interface SurveySlotProps {
  after: SurveyMoment;
  /** What was just finished (a session id, a lesson id): the survey belongs to it. */
  occasion: string;
}

/**
 * A one-question survey for natural pauses (a game's result, a finished lesson). Shows only when the
 * room was sampled for a survey meant for this moment, usage data sharing is on, this device wasn't
 * asked in the last 7 days, and not in picture-in-picture. Nothing but the choice is sent.
 */
export function SurveySlot({ after, occasion }: SurveySlotProps) {
  const { t } = useLingui();
  const labelId = useId();
  const roomSurveys = useRoom().snapshot?.experiments.surveys;
  const sharing = useSettings((s) => s.usageData);
  const compact = useIsCompact();
  const [state, setState] = useState<{ survey: SurveyId; answered: boolean } | null>(null);
  const [closed, setClosed] = useState(false);
  const short = useMediaQuery('(max-height: 820px)');
  const [unfolded, setUnfolded] = useState(false);

  useEffect(() => {
    if (state || closed || !sharing || compact) return;
    if (open?.occasion === occasion) {
      setState({ survey: open.survey, answered: false });
      return;
    }
    const now = Date.now();
    const survey = pickSurvey(roomSurveys ?? [], after, clock.askedAt(), now);
    if (!survey) return;
    clock.markAsked(now);
    open = { survey, occasion };
    setState({ survey, answered: false });
  }, [state, closed, sharing, compact, roomSurveys, after, occasion]);

  if (!state || closed || !sharing || compact) return null;
  if (state.answered)
    return (
      <p role="status" className="w-full text-center text-sm font-semibold text-muted-foreground">
        <Trans>Thanks! That helps us make Rok better.</Trans>
      </p>
    );

  const { survey } = state;
  const folded = short && !unfolded;
  const copy = COPY[survey];
  const choices = SURVEYS[survey].choices as readonly SurveyChoice[];
  return (
    <fieldset
      aria-labelledby={labelId}
      className={cn('flex w-full min-w-0 flex-col gap-2 border-t-3 border-ink/50 pt-2', folded && 'gap-1 pt-1')}
    >
      <div className="flex items-center gap-2">
        {folded ? (
          // Short screens: one row until tapped, so the board above keeps its size.
          <button
            type="button"
            id={labelId}
            aria-expanded={false}
            onClick={() => setUnfolded(true)}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg text-left text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="min-w-0 truncate">{t(copy.question)}</span>
            <ChevronDownIcon className="size-4 shrink-0 text-accent" aria-hidden />
          </button>
        ) : (
          <span id={labelId} className="min-w-0 flex-1 text-sm font-bold">
            {t(copy.question)}
          </span>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t`Not now`}
          className={cn('shrink-0', folded && 'size-7')}
          onClick={() => {
            track('survey_dismiss', { survey });
            open = null;
            setClosed(true);
          }}
        >
          <XIcon />
        </Button>
      </div>
      {!folded && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-3">
          {choices.map((choice) => (
            <Button
              key={choice}
              variant="secondary"
              size="sm"
              onClick={() => {
                track('survey_answer', { survey, choice });
                open = null;
                setState({ survey, answered: true });
              }}
            >
              {t((copy.choices as Record<SurveyChoice, MessageDescriptor>)[choice])}
            </Button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
