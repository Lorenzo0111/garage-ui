import * as React from 'react';
import { cn } from '@/lib/utils';
import { fieldClasses } from './styles';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        fieldClasses,
        'flex h-9 px-3 py-1',
        'file:border-0 file:bg-transparent file:text-sm file:font-medium',
        className,
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export { Input };
