import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** App-wide toasts. Call `toast('Saved!')` / `toast.error(...)` from 'sonner' anywhere. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="top-center"
      toastOptions={{
        classNames: {
          toast:
            'rounded-[14px]! border-3! border-ink! bg-popover! font-sans! font-semibold! text-popover-foreground! shadow-[0_5px_0_var(--ink)]!',
          description: 'text-muted-foreground!',
          success: '[&_[data-icon]]:text-primary!',
          error: '[&_[data-icon]]:text-destructive!',
        },
      }}
      {...props}
    />
  );
}
