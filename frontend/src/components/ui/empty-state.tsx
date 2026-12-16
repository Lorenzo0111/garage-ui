import * as React from 'react';
import { IconTile } from './icon-tile';
import { cn } from '@/lib/utils';

interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  tone?: 'primary' | 'neutral' | 'destructive';
}

export function EmptyState({ icon, title, description, action, tone = 'neutral', className, ...props }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-[var(--input)] px-6 py-14 text-center',
        className,
      )}
      {...props}
    >
      <IconTile icon={icon} tone={tone} size="lg" />
      <div className="space-y-1">
        <h3 className="type-heading text-[16px]">{title}</h3>
        {description && (
          <p className="mx-auto max-w-[46ch] text-[13.5px] text-[var(--muted-foreground)]">{description}</p>
        )}
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
