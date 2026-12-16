import { cn } from '@/lib/utils';

/** A roller door in a square: three slats under a lintel. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('h-6 w-6', className)}>
      <rect x="1" y="1" width="22" height="22" rx="3" fill="var(--signal)" />
      <path d="M5 8.5h14M5 12.5h14M5 16.5h14" stroke="var(--signal-ink)" strokeWidth="2" strokeLinecap="square" />
      <path d="M3.5 5h17" stroke="var(--signal-ink)" strokeWidth="1.5" />
    </svg>
  );
}
