import * as React from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, actions, className, children, ...props }: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-4 px-6 pt-7 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6 lg:px-8',
        className,
      )}
      {...props}
    >
      <div className="min-w-0">
        <h1 className="type-display truncate text-[30px] sm:text-[34px]">{title}</h1>
        {subtitle && (
          <div className="mt-1.5 max-w-[70ch] text-[13.5px] text-[var(--muted-foreground)]">{subtitle}</div>
        )}
        {children}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
