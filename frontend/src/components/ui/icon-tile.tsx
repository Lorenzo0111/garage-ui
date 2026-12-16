import * as React from 'react';
import { cn } from '@/lib/utils';
import { cva, type VariantProps } from 'class-variance-authority';

const iconTileVariants = cva(
  'inline-flex items-center justify-center shrink-0 rounded-[4px]',
  {
    variants: {
      tone: {
        primary: 'bg-[var(--signal-soft)] text-[var(--foreground)]',
        destructive: 'bg-[var(--danger-soft)] text-[var(--destructive)]',
        neutral: 'border border-[var(--border)] text-[var(--muted-foreground)]',
      },
      size: {
        sm: 'h-7 w-7 [&>svg]:h-4 [&>svg]:w-4',
        md: 'h-9 w-9 [&>svg]:h-[18px] [&>svg]:w-[18px]',
        lg: 'h-12 w-12 [&>svg]:h-6 [&>svg]:w-6',
      },
    },
    defaultVariants: { tone: 'primary', size: 'md' },
  }
);

export interface IconTileProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof iconTileVariants> {
  icon: React.ReactNode;
}

export function IconTile({ icon, tone, size, className, ...props }: IconTileProps) {
  return (
    <div className={cn(iconTileVariants({ tone, size }), className)} {...props}>
      {icon}
    </div>
  );
}
