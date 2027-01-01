import { type ReactNode, useId } from 'react';
import { cn } from '@/lib/utils';
import { Switch } from '@/ui/switch';

/** One setting: a title and a hint beside a switch. */
export function SwitchRow({
  title,
  hint,
  info,
  checked,
  onCheckedChange,
  action,
  disabled,
  className,
  children,
}: {
  title: ReactNode;
  hint: ReactNode;
  /** A "?" next to the title for beginners (kept outside the label so tapping it doesn't flip the switch). */
  info?: ReactNode;
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
  /** A small button before the switch, like a sound's play button. */
  action?: ReactNode;
  disabled?: boolean;
  className?: string;
  /** Extra content under the row, like "Reset tips". */
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-2 border-ink border-b-2 py-3 last:border-b-0', className)}>
      <div className="flex items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5">
            <label htmlFor={id} className="cursor-pointer font-extrabold">
              {title}
            </label>
            {info}
          </span>
          <label htmlFor={id} className="cursor-pointer text-xs font-semibold text-muted-foreground">
            {hint}
          </label>
        </div>
        {action}
        <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
      </div>
      {children}
    </div>
  );
}
