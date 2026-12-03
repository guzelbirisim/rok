import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** App-wide toasts. Call `toast('Saved!')` / `toast.error(...)` from 'sonner' anywhere. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="top-center"
      toastOptions={{
        classNames: {
          toast: 'rounded-2xl! border! border-white/10! bg-popover! font-sans! font-semibold! text-popover-foreground! shadow-pop!',
          description: 'text-muted-foreground!',
          success: '[&_[data-icon]]:text-primary!',
          error: '[&_[data-icon]]:text-destructive!',
        },
      }}
      {...props}
    />
  );
}
