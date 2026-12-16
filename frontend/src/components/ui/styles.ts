import { cva } from 'class-variance-authority';

export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 whitespace-nowrap select-none',
    'rounded-[4px] text-[13.5px] font-medium',
    'transition-[background-color,color,border-color,box-shadow] duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)]',
    'disabled:pointer-events-none disabled:opacity-45',
    '[&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0',
  ].join(' '),
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--primary)] text-[var(--primary-foreground)] hover:bg-[color-mix(in_srgb,var(--primary)_86%,var(--background))] cursor-pointer',
        secondary:
          'bg-[var(--card)] border border-[var(--input)] text-[var(--foreground)] hover:border-[var(--foreground)] cursor-pointer',
        ghost:
          'bg-transparent text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)] cursor-pointer',
        destructive:
          'bg-[var(--destructive)] text-[var(--destructive-foreground)] hover:bg-[color-mix(in_srgb,var(--destructive)_88%,black)] cursor-pointer',
        link:
          'h-auto px-0 text-[var(--foreground)] underline decoration-[var(--signal)] decoration-2 underline-offset-4 hover:decoration-[var(--foreground)] cursor-pointer',
      },
      size: {
        sm: 'h-8 px-2.5',
        default: 'h-9 px-3.5',
        lg: 'h-10 px-5 text-[14px]',
        'icon-sm': 'h-8 w-8 p-0',
        icon: 'h-9 w-9 p-0',
        'icon-lg': 'h-10 w-10 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  }
);

export const fieldClasses = [
  'w-full rounded-[4px] border border-[var(--input)] bg-[var(--card)] text-[14px] text-[var(--foreground)]',
  'placeholder:text-[var(--muted-foreground)] placeholder:opacity-80',
  'transition-[border-color,box-shadow] duration-150',
  'focus-visible:outline-none focus-visible:border-[var(--foreground)] focus-visible:shadow-[0_0_0_3px_var(--signal-soft)]',
  'disabled:cursor-not-allowed disabled:opacity-50',
].join(' ');
