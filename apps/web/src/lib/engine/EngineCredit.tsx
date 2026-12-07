import { Trans } from '@lingui/react/macro';
import { Cpu } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ExternalLink } from '@/ui/kit/ExternalLink';

const SOURCE_URL = 'https://github.com/official-stockfish/Stockfish';

/** License notice for the bundled engine (GPL-3.0 asks us to point to the source). */
export function EngineCredit({ className }: { className?: string }) {
  return (
    <p className={cn('inline-flex items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <Cpu className="size-3.5" aria-hidden />
      <Trans>
        Powered by{' '}
        <ExternalLink href={SOURCE_URL} className="font-semibold underline-offset-2 hover:underline">
          Stockfish
        </ExternalLink>
      </Trans>
      (GPL-3.0)
    </p>
  );
}
