import { useLingui } from '@lingui/react';
import { Trans } from '@lingui/react/macro';
import { type ReactNode, useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { renderText, type Text } from '@/lib/i18n/text';
import { Button, type ButtonProps } from '@/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/dialog';
import { Illustration } from '@/ui/kit/Illustration';

export interface ConfirmButtonProps extends Omit<ButtonProps, 'onClick' | 'title'> {
  title: Text;
  description?: Text;
  illustration?: IllustrationName;
  confirmLabel: Text;
  /** The way out; default "Keep going". */
  cancelLabel?: Text;
  confirmVariant?: ButtonProps['variant'];
  onConfirm: () => void;
  children: ReactNode;
}

/** A button that asks "are you sure?" first (resign, leave). */
export function ConfirmButton({
  title,
  description,
  illustration = 'dizzyFace',
  confirmLabel,
  cancelLabel,
  confirmVariant = 'danger',
  onConfirm,
  children,
  ...button
}: ConfirmButtonProps) {
  const { i18n } = useLingui();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button {...button}>{children}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-xs">
        <DialogHeader className="items-center text-center">
          <Illustration name={illustration} className="size-16" />
          <DialogTitle>{renderText(i18n, title)}</DialogTitle>
          {description && <DialogDescription>{renderText(i18n, description)}</DialogDescription>}
        </DialogHeader>
        <DialogFooter className="grid grid-cols-2 gap-2">
          <DialogClose asChild>
            <Button variant="secondary">{cancelLabel ? renderText(i18n, cancelLabel) : <Trans>Keep going</Trans>}</Button>
          </DialogClose>
          <Button
            variant={confirmVariant}
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {renderText(i18n, confirmLabel)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
