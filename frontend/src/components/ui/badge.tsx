import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[3px] px-1.5 py-px text-[12px] font-medium leading-[18px] whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'border border-[var(--border)] text-[var(--muted-foreground)]',
        success: 'bg-[var(--ok-soft)] text-[var(--ok)]',
        warning: 'bg-[var(--warn-soft)] text-[var(--warn)]',
        danger: 'bg-[var(--danger-soft)] text-[var(--destructive)]',
        primary: 'bg-[var(--primary)] text-[var(--primary-foreground)]',
        signal: 'bg-[var(--signal)] text-[var(--signal-ink)]',
      },
    },
    defaultVariants: { variant: 'neutral' },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
