import { type ReactNode, useState } from 'react';
import type { IllustrationName } from '@/assets/illustrations';
import { Button, type ButtonProps } from '@/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/ui/dialog';
import { Illustration } from '@/ui/kit/Illustration';

export interface ConfirmButtonProps extends Omit<ButtonProps, 'onClick' | 'title'> {
  title: string;
  description?: string;
  illustration?: IllustrationName;
  confirmLabel: string;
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
  confirmVariant = 'danger',
  onConfirm,
  children,
  ...button
}: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button {...button}>{children}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-xs">
        <DialogHeader className="items-center text-center">
          <Illustration name={illustration} className="size-16" />
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <DialogFooter className="grid grid-cols-2 gap-2">
          <DialogClose asChild>
            <Button variant="secondary">Keep going</Button>
          </DialogClose>
          <Button
            variant={confirmVariant}
            onClick={() => {
              setOpen(false);
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
