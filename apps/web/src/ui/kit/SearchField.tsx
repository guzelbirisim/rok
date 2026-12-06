import { SearchIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A compact search box with a magnifier; `label` is its placeholder and accessible name. */
export function SearchField({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <label className={cn('relative block', className)}>
      <span className="sr-only">{label}</span>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        value={value}
        maxLength={40}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className="h-10 w-full min-w-0 rounded-[14px] border-3 border-ink bg-muted pr-3 pl-9 text-sm font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/30"
      />
    </label>
  );
}
