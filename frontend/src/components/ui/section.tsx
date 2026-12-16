import * as React from 'react';
import { cn } from '@/lib/utils';
import { fieldClasses } from './styles';

/** Page body for a bucket tab or settings page. */
export function PageBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-6 py-6 pb-14 lg:px-8', className)} {...props} />;
}

interface SectionProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  tone?: 'default' | 'danger';
}

/**
 * A settings section: a narrow column that says what this is and why it
 * matters, next to the controls. Stacks on small screens.
 */
export function Section({ title, description, actions, tone = 'default', className, children, ...props }: SectionProps) {
  return (
    <section
      className={cn(
        'grid gap-x-10 gap-y-4 border-t py-7 first:border-t-0 first:pt-0 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]',
        tone === 'danger' ? 'border-[var(--danger-border)]' : 'border-[var(--border)]',
        className,
      )}
      {...props}
    >
      <div className="min-w-0">
        <h2 className={cn('type-heading text-[16px]', tone === 'danger' && 'text-[var(--destructive)]')}>{title}</h2>
        {description && (
          <div className="mt-1.5 space-y-2 text-[13px] leading-relaxed text-[var(--muted-foreground)]">{description}</div>
        )}
        {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

interface FieldProps {
  label: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function Field({ label, htmlFor, hint, error, className, children }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-[13px] font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-[12.5px] text-[var(--destructive)]">{error}</p>
      ) : hint ? (
        <p className="text-[12.5px] text-[var(--muted-foreground)]">{hint}</p>
      ) : null}
    </div>
  );
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(fieldClasses, 'block min-h-[84px] px-3 py-2 leading-snug', className)} {...props} />
  ),
);
Textarea.displayName = 'Textarea';

/** Inline notice, for explanations and recoverable errors inside a page. */
export function Notice({
  tone = 'info',
  title,
  children,
  icon,
  className,
}: {
  tone?: 'info' | 'warn' | 'danger';
  title?: React.ReactNode;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'info' ? 'note' : 'alert'}
      className={cn(
        'flex gap-3 rounded-md border-l-[3px] px-4 py-3 text-[13px]',
        tone === 'info' && 'border-[var(--foreground)] bg-[var(--surface-sunken)]',
        tone === 'warn' && 'border-[var(--warn)] bg-[var(--warn-soft)]',
        tone === 'danger' && 'border-[var(--destructive)] bg-[var(--danger-soft)]',
        className,
      )}
    >
      {icon && <span className="mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>}
      <div className="min-w-0 space-y-1">
        {title && <p className="font-medium text-[var(--foreground)]">{title}</p>}
        {children && <div className="text-[var(--muted-foreground)] [&_a]:text-[var(--foreground)] [&_a]:underline [&_a]:decoration-[var(--signal)] [&_a]:decoration-2 [&_a]:underline-offset-4">{children}</div>}
      </div>
    </div>
  );
}
