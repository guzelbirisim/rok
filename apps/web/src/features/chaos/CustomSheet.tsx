import { Trans, useLingui } from '@lingui/react/macro';
import type { ReactNode } from 'react';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@/ui/drawer';
import { InfoHint } from '@/ui/kit/InfoHint';
import { ChaosSetup } from '../modes/chaos/ChaosSetup';
import { ChaosFfaSetup } from '../modes/chaosffa/ChaosFfaSetup';
import { configFor, useSetup } from '../play/setupStore';

/**
 * Every Chaos option in one place: rules, extras, clock and color for duels, or the rules of a
 * Free-for-all table. A bottom sheet on phones, a dialog from 640px, like the help sheets.
 */
export function CustomSheet({
  open,
  onOpenChange,
  format,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  format: 'duel' | 'ffa';
  onDone: () => void;
}) {
  const { t } = useLingui();
  const wide = useMediaQuery('(min-width: 640px)');
  const { configs, setConfig } = useSetup();
  const title = format === 'duel' ? t`Custom duel` : t`Free-for-all rules`;
  const body = (
    Title: typeof DialogTitle | typeof DrawerTitle,
    Description: typeof DialogDescription | typeof DrawerDescription,
  ): ReactNode => (
    <>
      <div className="flex items-center gap-1.5 pr-10">
        <Title className="arcade-title text-2xl">{title}</Title>
        <InfoHint title={t`Custom`} side="bottom">
          <Trans>Mix any rules you like. Tap the "?" next to a row to see what it does.</Trans>
        </InfoHint>
      </div>
      <Description className="sr-only">
        <Trans>Pick the rules for your next game.</Trans>
      </Description>
      {format === 'duel' ? (
        <ChaosSetup value={configFor(configs, 'chaos')} onChange={(config) => setConfig('chaos', config)} />
      ) : (
        <ChaosFfaSetup value={configFor(configs, 'chaosffa')} onChange={(config) => setConfig('chaosffa', config)} />
      )}
      <Button className="shrink-0 self-stretch sm:self-end" onClick={onDone}>
        <Trans>Done</Trans>
      </Button>
    </>
  );
  if (wide) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-xl gap-5">{body(DialogTitle, DialogDescription)}</DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto pb-1">{body(DrawerTitle, DrawerDescription)}</div>
      </DrawerContent>
    </Drawer>
  );
}
