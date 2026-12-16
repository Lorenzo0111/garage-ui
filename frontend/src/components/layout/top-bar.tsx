import { Breadcrumb, type BreadcrumbItem } from '@/components/ui/breadcrumb';

interface TopBarProps {
  crumbs: BreadcrumbItem[];
}

/** Location strip above the page: only shown when there is a trail to follow. */
export function TopBar({ crumbs }: TopBarProps) {
  return (
    <div
      className={
        'flex h-12 shrink-0 items-center border-b border-[var(--border)] px-6 pl-14 md:pl-6 lg:px-8' +
        // A single crumb only repeats the page title: keep the strip on
        // mobile, where it holds the menu button.
        (crumbs.length <= 1 ? ' md:hidden' : '')
      }
    >
      <Breadcrumb items={crumbs} />
    </div>
  );
}
