import { BrandMark } from '@/components/layout/brand-mark';

interface AuthFrameProps {
  description: React.ReactNode;
  children: React.ReactNode;
}

/** Shared layout for every sign-in variant: a narrow left-aligned column with a hazard-striped threshold. */
export function AuthFrame({ description, children }: AuthFrameProps) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-[var(--background)]">
      <header className="flex items-center gap-2.5 px-6 py-6 sm:px-10">
        <BrandMark className="h-7 w-7" />
        <span className="type-heading text-[17px]">Garage</span>
      </header>
      <main className="flex flex-1 items-center px-6 pb-24 sm:px-10 lg:pl-[16vw]">
        <div className="w-full max-w-sm">
          <h1 className="type-display text-[40px] leading-none">Sign in</h1>
          <p className="mt-3 text-[14px] text-[var(--muted-foreground)]">{description}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
      {/* The one decorative element: a door threshold in hazard stripes. */}
      <div
        aria-hidden
        className="h-2 w-full"
        style={{
          backgroundImage:
            'repeating-linear-gradient(-45deg, var(--signal) 0 10px, var(--rail) 10px 20px)',
        }}
      />
    </div>
  );
}
