import { Loader2 } from 'lucide-react';

/** Placeholder shown in a page slot while its lazily loaded chunk arrives. */
export function PageFallback() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="flex items-center justify-center gap-2 px-5 py-16 text-[13px] text-[var(--muted-foreground)]"
    >
      <Loader2 className="h-4 w-4 animate-spin" /> Loading…
    </div>
  );
}
