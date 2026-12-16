import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SwitchProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(
  ({ className, checked, onCheckedChange, ...props }, ref) => {
    return (
      <span className="relative inline-flex shrink-0 items-center">
        <input
          type="checkbox"
          role="switch"
          className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer appearance-none opacity-0 disabled:cursor-not-allowed"
          ref={ref}
          checked={checked}
          onChange={(e) => onCheckedChange?.(e.target.checked)}
          {...props}
        />
        <div
          className={cn(
            'relative h-[22px] w-10 rounded-full border-2 transition-colors',
            checked ? 'border-[var(--primary)] bg-[var(--primary)]' : 'border-[var(--input)] bg-[var(--input)]',
            'peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--ring)] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[var(--background)]',
            'peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
            className
          )}
        >
          <span
            className={cn(
              'absolute top-0 left-0 h-[18px] w-[18px] rounded-full shadow-sm transition-transform',
              checked ? 'translate-x-[18px] bg-[var(--primary-foreground)]' : 'translate-x-0 bg-[var(--card)] dark:bg-[var(--muted-foreground)]'
            )}
          />
        </div>
      </span>
    );
  }
);
Switch.displayName = 'Switch';

export { Switch };
