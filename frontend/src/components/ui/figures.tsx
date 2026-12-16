import { cn } from '@/lib/utils';

export interface FigureItem {
  label: string;
  value: string;
  detail?: string;
  tone?: 'warn';
}

/** A ruled row of headline figures: two columns on phones, four on desktop. */
export function Figures({ items }: { items: FigureItem[] }) {
  return (
    <dl className="mx-6 grid grid-cols-2 border-y border-[var(--border)] lg:mx-8 lg:grid-cols-4">
      {items.map((f, i) => (
        <div
          key={f.label}
          className={cn(
            'px-0 py-4 sm:px-5',
            i % 2 === 1 && 'border-l border-[var(--border)] pl-5',
            i >= 2 && 'border-t border-[var(--border)] lg:border-t-0',
            i === 2 && 'lg:border-l lg:pl-5',
            i === 0 && 'sm:pl-0',
          )}
        >
          <dt className="text-[12.5px] text-[var(--muted-foreground)]">{f.label}</dt>
          <dd className={cn('type-heading tabular mt-1 text-[24px]', f.tone === 'warn' && 'text-[var(--warn)]')}>{f.value}</dd>
          {f.detail && <dd className="mt-0.5 text-[12.5px] text-[var(--muted-foreground)]">{f.detail}</dd>}
        </div>
      ))}
    </dl>
  );
}
