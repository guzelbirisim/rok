import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { SimulConfig, TimeControl } from '@rok/shared';
import { cn } from '@/lib/utils';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ToggleGroup, ToggleGroupItem } from '@/ui/toggle-group';
import { SETUP_CHOICE, SetupRow } from '../shared/SetupRow';
import { describeTimeControl } from '../shared/timeControl';

/** The simul clock presets (spec): untimed by default, or 5+3 and 10+5 per board. */
const CLOCKS: { id: string; timeControl: TimeControl | null }[] = [
  { id: 'none', timeControl: null },
  { id: '5+3', timeControl: { initialMs: 5 * 60_000, incrementMs: 3_000 } },
  { id: '10+5', timeControl: { initialMs: 10 * 60_000, incrementMs: 5_000 } },
];

const COLORS: { value: SimulConfig['colors']; label: MessageDescriptor }[] = [
  { value: 'white', label: msg`Host is White` },
  { value: 'alternate', label: msg`Take turns` },
];

const clockId = (tc: TimeControl | null) =>
  CLOCKS.find((c) => c.timeControl?.initialMs === tc?.initialMs && c.timeControl?.incrementMs === tc?.incrementMs)?.id ?? '';

/** Clock per board and which color the host plays. */
export function SimulSetup({ value, onChange }: { value: SimulConfig; onChange: (config: SimulConfig) => void }) {
  const { t } = useLingui();
  return (
    <div className="flex flex-col gap-3">
      <SetupRow
        label={t`Clock`}
        hint={
          <InfoHint title={msg`Simul clocks`}>
            <Trans>
              Every board has its own two clocks. "5+3" gives each friend 5 minutes plus 3 seconds per move. The host gets twice the time on
              each board, and their clock there only runs while it's their move on that board.
            </Trans>
          </InfoHint>
        }
      >
        <ToggleGroup
          type="single"
          aria-label={t`Clock`}
          value={clockId(value.timeControl)}
          onValueChange={(id) => {
            const picked = CLOCKS.find((c) => c.id === id);
            if (picked) onChange({ ...value, timeControl: picked.timeControl });
          }}
          className="grid grid-cols-3 gap-x-2 gap-y-3 sm:flex"
        >
          {CLOCKS.map((c) => (
            <ToggleGroupItem
              key={c.id}
              value={c.id}
              className={cn(SETUP_CHOICE, 'px-2 tabular-nums', c.timeControl && 'font-display text-base normal-case tracking-normal')}
            >
              {t(describeTimeControl(c.timeControl))}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </SetupRow>
      <SetupRow
        label={t`Colors`}
        hint={
          <InfoHint title={msg`Host colors`}>
            <Trans>Take turns: the host is White on boards 1, 3 and 5 and Black on 2, 4 and 6.</Trans>
          </InfoHint>
        }
      >
        <ToggleGroup
          type="single"
          aria-label={t`Host colors`}
          value={value.colors}
          onValueChange={(colors) => {
            const picked = COLORS.find((c) => c.value === colors);
            if (picked) onChange({ ...value, colors: picked.value });
          }}
          className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex"
        >
          {COLORS.map((c) => (
            <ToggleGroupItem key={c.value} value={c.value} className={cn(SETUP_CHOICE, 'px-2.5')}>
              {t(c.label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </SetupRow>
    </div>
  );
}
