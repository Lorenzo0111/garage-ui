import { Link, useLocation } from 'react-router';
import { cn } from '@/lib/utils';
import { BookOpen, Database, KeyRound, LayoutGrid, LogOut, Monitor, Moon, Server, Sun } from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { useQuery } from '@tanstack/react-query';
import { healthApi, garageApi } from '@/lib/api';
import { usePermissions } from '@/hooks/usePermissions';
import { useTheme } from '@/components/theme-context';
import { BrandMark } from './brand-mark';
import { queryKeys } from '@/lib/query-client';

interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  visible?: (p: ReturnType<typeof usePermissions>) => boolean;
}

const navItems: NavItem[] = [
  { title: 'Overview', href: '/', icon: LayoutGrid },
  { title: 'Buckets', href: '/buckets', icon: Database, visible: (p) => p.hasAnyPerm('bucket.list') },
  { title: 'Access keys', href: '/access', icon: KeyRound, visible: (p) => p.hasClusterPerm('key.list') },
  { title: 'Cluster', href: '/cluster', icon: Server, visible: (p) => p.hasAnyClusterAccess },
];

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

function ClusterPulse() {
  const perms = usePermissions();
  const { data: health } = useQuery({
    queryKey: queryKeys.cluster.health(),
    queryFn: garageApi.getClusterHealth,
    refetchInterval: 30000,
    enabled: perms.hasClusterPerm('cluster.health'),
    retry: false,
  });
  if (!health) return null;
  const up = health.storageNodesUp;
  const total = health.storageNodes;
  const tone = health.status === 'healthy' ? 'bg-[var(--ok)]' : health.status === 'degraded' ? 'bg-[var(--warn)]' : 'bg-[var(--destructive)]';
  return (
    <Link
      to="/cluster"
      className="mx-3 mt-1 flex items-center gap-2 rounded-[4px] px-2 py-1.5 text-[12.5px] text-[var(--rail-muted)] hover:bg-[var(--rail-hover)] hover:text-[var(--rail-foreground)]"
    >
      <span className={cn('h-2 w-2 shrink-0 rounded-full', tone)} aria-hidden="true" />
      <span className="truncate">
        {health.status === 'healthy' ? 'Healthy' : health.status === 'degraded' ? 'Degraded' : 'Unavailable'}, {up} of {total} nodes up
      </span>
    </Link>
  );
}

function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const options = [
    { value: 'light', icon: Sun, label: 'Light theme' },
    { value: 'dark', icon: Moon, label: 'Dark theme' },
    { value: 'system', icon: Monitor, label: 'Follow system theme' },
  ] as const;
  return (
    <div role="radiogroup" aria-label="Theme" className="flex rounded-[4px] border border-white/10 p-0.5">
      {options.map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          aria-label={label}
          title={label}
          onClick={() => setTheme(value)}
          className={cn(
            'inline-flex h-6 w-7 items-center justify-center rounded-[3px] transition-colors',
            theme === value ? 'bg-[var(--rail-hover)] text-[var(--signal)]' : 'text-[var(--rail-muted)] hover:text-[var(--rail-foreground)]',
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const location = useLocation();
  const { config, user, logout } = useAuthStore();
  const perms = usePermissions();

  const { data: uiVersion } = useQuery({
    queryKey: ['ui-version'],
    queryFn: healthApi.getVersion,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const { data: nodeInfo } = useQuery({
    queryKey: ['garage-version'],
    queryFn: () => garageApi.getNodeInfo('self'),
    staleTime: 5 * 60 * 1000,
    retry: false,
    enabled: !!(config && (config.admin.enabled || config.oidc.enabled)),
  });

  const garageVersion = nodeInfo ? Object.values(nodeInfo.success)[0]?.garageVersion : undefined;
  const hasUser = !!(config && (config.admin.enabled || config.oidc.enabled) && user);

  const isActive = (href: string) =>
    href === '/'
      ? location.pathname === '/'
      : location.pathname === href || location.pathname.startsWith(href + '/');

  return (
    <aside
      className={cn(
        'flex h-full w-60 shrink-0 flex-col border-r border-[var(--rail-edge)] bg-[var(--rail)] text-[var(--rail-foreground)] transition-transform duration-200 ease-out md:translate-x-0',
        'fixed md:static z-50',
        isOpen ? 'translate-x-0' : '-translate-x-full',
      )}
    >
      <div className="flex h-14 items-center gap-2.5 px-5">
        <BrandMark />
        <span className="type-display text-[19px] text-white">Garage</span>
      </div>
      <ClusterPulse />

      <nav aria-label="Main" className="mt-4 flex-1 overflow-y-auto px-3 scrollbar-thin">
        <ul className="space-y-0.5">
          {navItems
            .filter((item) => !item.visible || item.visible(perms))
            .map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    to={item.href}
                    onClick={onClose}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'relative flex h-9 items-center gap-2.5 rounded-[4px] px-2.5 text-[14px] transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--signal)]',
                      active
                        ? 'bg-[var(--rail-hover)] font-medium text-white'
                        : 'text-[var(--rail-foreground)]/80 hover:bg-[var(--rail-hover)] hover:text-white',
                    )}
                  >
                    {active && (
                      <span aria-hidden="true" className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r-sm bg-[var(--signal)]" />
                    )}
                    <Icon className={cn('h-4 w-4', active ? 'text-[var(--signal)]' : 'text-[var(--rail-muted)]')} />
                    {item.title}
                  </Link>
                </li>
              );
            })}
        </ul>
      </nav>

      <div className="space-y-3 border-t border-white/[0.07] px-5 py-4 text-[12.5px]">
        {hasUser && (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-medium text-white">{user?.name || user?.username}</div>
              {user?.email && <div className="truncate text-[var(--rail-muted)]">{user.email}</div>}
            </div>
            <button
              type="button"
              onClick={() => logout()}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-[var(--rail-muted)] hover:bg-[var(--rail-hover)] hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <ThemeSwitch />
          <a
            href="https://garagehq.deuxfleurs.fr/documentation/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[var(--rail-muted)] hover:text-white"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Docs
          </a>
        </div>
        {(uiVersion || garageVersion) && (
          <div className="text-[11.5px] leading-snug text-[var(--rail-muted)]">
            {garageVersion && <div>Garage {garageVersion}</div>}
            {uiVersion && <div>Console {uiVersion}</div>}
          </div>
        )}
      </div>
    </aside>
  );
}
