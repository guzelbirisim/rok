import { msg } from '@lingui/core/macro';
import type { TournamentFormat } from '@rok/shared';
import { HowToPlayButton } from '@/ui/kit';
import { FORMAT_HELP } from './howTo';

/** "How it works" for a tournament format. `firstTime`: open it by itself the first time someone sees this format. */
export function FormatHowTo({ format, size, firstTime }: { format: TournamentFormat; size?: 'sm' | 'md'; firstTime?: boolean }) {
  const { summary: _, ...help } = FORMAT_HELP[format];
  return <HowToPlayButton {...help} label={msg`How it works`} size={size} firstTimeKey={firstTime ? `tournament:${format}` : undefined} />;
}
