import { useMemo } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CircleCheck, Clock, Database, Gauge, ServerOff, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { useDashboardData } from '@/hooks/useApi';
import { usePermissions } from '@/hooks/usePermissions';
import { accessApi, garageApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-client';
import { formatBytes, formatCount } from '@/lib/file-utils';
import { sortItems } from '@/lib/sort-utils';
import { cn } from '@/lib/utils';
import type { AccessKey, Bucket, ClusterHealth, ClusterNode } from '@/types';


const LARGEST_ROWS = 8;

const plural = (n: number, one: string, many = one + 's') => `${formatCount(n)} ${n === 1 ? one : many}`;

// ------------------------------------------------------------ capacity strip

interface ZoneGroup {
  zone: string;
  nodes: ClusterNode[];
  weight: number;
}

function groupByZone(nodes: ClusterNode[]): ZoneGroup[] {
  const zones = new Map<string, ClusterNode[]>();
  for (const n of nodes) {
    if (!n.role) continue; // gateway or unassigned nodes hold no data
    const z = n.role.zone || 'no zone';
    zones.set(z, [...(zones.get(z) ?? []), n]);
  }
  return [...zones.entries()]
    .map(([zone, list]) => ({
      zone,
      nodes: list.sort((a, b) => (a.hostname ?? a.id).localeCompare(b.hostname ?? b.id)),
      weight: list.reduce((s, n) => s + nodeWeight(n), 0),
    }))
    .sort((a, b) => a.zone.localeCompare(b.zone));
}

function nodeWeight(n: ClusterNode) {
  return n.role?.capacity ?? n.dataPartition?.total ?? 1;
}

function CapacityStrip({ nodes }: { nodes: ClusterNode[] }) {
  const zones = groupByZone(nodes);
  const total = zones.reduce((s, z) => s + z.weight, 0);
  const online = nodes.filter((n) => n.isUp && n.dataPartition);
  const diskTotal = online.reduce((s, n) => s + (n.dataPartition?.total ?? 0), 0);
  const diskUsed = online.reduce((s, n) => s + ((n.dataPartition?.total ?? 0) - (n.dataPartition?.available ?? 0)), 0);
  if (zones.length === 0 || total === 0) return null;

  return (
    <section aria-labelledby="capacity-heading" className="px-6 lg:px-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="capacity-heading" className="type-heading text-[15px]">Disk capacity by zone</h2>
        {diskTotal > 0 && (
          <p className="tabular text-[13px] text-[var(--muted-foreground)]">
            <span className="font-medium text-[var(--foreground)]">{formatBytes(diskUsed, 1)}</span> used of{' '}
            {formatBytes(diskTotal, 1)} on nodes that are up
          </p>
        )}
      </div>

      <div className="mt-4 flex w-full gap-1.5" role="list" aria-label="Zones">
        {zones.map((z) => (
          <div key={z.zone} role="listitem" className="min-w-0" style={{ flex: `${z.weight} 1 0` }}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2 border-b border-[var(--foreground)] pb-1">
              <span className="truncate text-[13px] font-semibold">{z.zone}</span>
              <span className="shrink-0 text-[12px] text-[var(--muted-foreground)]">{plural(z.nodes.length, 'node')}</span>
            </div>
            <div className="flex gap-[3px]">
              {z.nodes.map((n) => (
                <NodeCell key={n.id} node={n} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[var(--muted-foreground)]">
        <Legend swatch="bg-[var(--signal)]" label="Used" />
        <Legend swatch="bg-[var(--card)] border border-[var(--input)]" label="Free" />
        <Legend swatch="hatch border border-[var(--danger-border)]" label="Node down" />
        <span>Width follows the capacity assigned in the cluster layout.</span>
      </div>
    </section>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={cn('inline-block h-2.5 w-4 rounded-[2px]', swatch)} />
      {label}
    </span>
  );
}

function NodeCell({ node }: { node: ClusterNode }) {
  const part = node.dataPartition;
  const usedRatio = part && part.total > 0 ? (part.total - part.available) / part.total : 0;
  const name = node.hostname || node.id.slice(0, 12);
  const status = !node.isUp
    ? `down${node.lastSeenSecsAgo != null ? `, last seen ${formatAgo(node.lastSeenSecsAgo)}` : ''}`
    : part
      ? `${formatBytes(part.total - part.available, 1)} used of ${formatBytes(part.total, 1)}`
      : 'up';
  return (
    <Link
      to="/cluster"
      className="group min-w-0 focus-visible:outline-none"
      style={{ flex: `${nodeWeight(node)} 1 0` }}
      title={`${name}: ${status}`}
    >
      <div
        className={cn(
          'relative h-14 overflow-hidden rounded-[3px] border transition-colors group-hover:border-[var(--foreground)] group-focus-visible:ring-2 group-focus-visible:ring-[var(--ring)]',
          node.isUp ? 'border-[var(--input)] bg-[var(--card)]' : 'hatch border-[var(--danger-border)] bg-[var(--danger-soft)]',
        )}
      >
        {node.isUp && (
          <div
            className="absolute inset-y-0 left-0 bg-[var(--signal)]"
            style={{ width: `${Math.max(usedRatio * 100, usedRatio > 0 ? 1.5 : 0)}%` }}
          />
        )}
        {node.isUp && part && (
          <span className="tabular absolute right-2 bottom-1.5 text-[12px] font-medium text-[var(--foreground)]">
            {Math.round(usedRatio * 100)}%
          </span>
        )}
      </div>
      <div className="mt-1.5 truncate text-[12.5px] font-medium">{name}</div>
      <div className={cn('truncate text-[12px]', node.isUp ? 'text-[var(--muted-foreground)]' : 'text-[var(--destructive)]')}>
        {status}
      </div>
    </Link>
  );
}

function formatAgo(secs: number) {
  if (secs < 90) return `${secs}s ago`;
  if (secs < 5400) return `${Math.round(secs / 60)} min ago`;
  if (secs < 129600) return `${Math.round(secs / 3600)} h ago`;
  return `${Math.round(secs / 86400)} days ago`;
}

// ------------------------------------------------------------------ figures

function Figures({ items }: { items: { label: string; value: string; detail?: string; tone?: 'warn' }[] }) {
  return (
    <dl className="mx-6 grid grid-cols-2 border-y border-[var(--border)] lg:mx-8 lg:grid-cols-4">
      {items.map((f, i) => (
        <div
          key={f.label}
          className={cn(
            'px-0 py-4 sm:px-5',
            i % 2 === 1 && 'border-l border-[var(--border)] pl-5',
            i >= 2 && 'border-t border-[var(--border)] lg:border-t-0',
            i === 2 && 'lg:border-l lg:pl-5',
            i === 0 && 'sm:pl-0',
          )}
        >
          <dt className="text-[12.5px] text-[var(--muted-foreground)]">{f.label}</dt>
          <dd className={cn('type-heading tabular mt-1 text-[24px]', f.tone === 'warn' && 'text-[var(--warn)]')}>{f.value}</dd>
          {f.detail && <dd className="mt-0.5 text-[12.5px] text-[var(--muted-foreground)]">{f.detail}</dd>}
        </div>
      ))}
    </dl>
  );
}

// ---------------------------------------------------------- needs attention

interface Issue {
  key: string;
  icon: React.ReactNode;
  severity: 'danger' | 'warn';
  title: string;
  detail: string;
  to: string;
}

function collectIssues(health: ClusterHealth | null, nodes: ClusterNode[], buckets: Bucket[], keys: AccessKey[]): Issue[] {
  const issues: Issue[] = [];
  for (const n of nodes) {
    if (!n.isUp && n.role) {
      issues.push({
        key: `node-${n.id}`,
        icon: <ServerOff />,
        severity: 'danger',
        title: `${n.hostname || n.id.slice(0, 12)} is down`,
        detail: `Zone ${n.role.zone}${n.lastSeenSecsAgo != null ? `, last seen ${formatAgo(n.lastSeenSecsAgo)}` : ''}.`,
        to: '/cluster',
      });
    }
  }
  if (health && health.partitionsAllOk < health.partitions) {
    const missing = health.partitions - health.partitionsAllOk;
    issues.push({
      key: 'partitions',
      icon: <AlertTriangle />,
      severity: health.partitionsQuorum < health.partitions ? 'danger' : 'warn',
      title: `${plural(missing, 'partition')} not fully replicated`,
      detail:
        health.partitionsQuorum < health.partitions
          ? `${health.partitions - health.partitionsQuorum} have lost quorum: some data cannot be read or written.`
          : 'Data is readable and writable, but with fewer copies than configured.',
      to: '/cluster',
    });
  }
  for (const b of buckets) {
    const max = b.quotas?.maxSize;
    if (max && b.size != null && b.size / max >= 0.8) {
      issues.push({
        key: `quota-${b.name}`,
        icon: <Gauge />,
        severity: b.size / max >= 0.95 ? 'danger' : 'warn',
        title: `${b.name} is at ${Math.round((b.size / max) * 100)}% of its size quota`,
        detail: `${formatBytes(b.size, 1)} of ${formatBytes(max, 1)}. Writes fail once the quota is reached.`,
        to: `/buckets/${b.name}/settings`,
      });
    }
    const maxObj = b.quotas?.maxObjects;
    if (maxObj && b.objectCount != null && b.objectCount / maxObj >= 0.8) {
      issues.push({
        key: `quota-obj-${b.name}`,
        icon: <Gauge />,
        severity: 'warn',
        title: `${b.name} is at ${Math.round((b.objectCount / maxObj) * 100)}% of its object quota`,
        detail: `${formatCount(b.objectCount)} of ${formatCount(maxObj)} objects.`,
        to: `/buckets/${b.name}/settings`,
      });
    }
  }
  const soon = Date.now() + 30 * 86400000;
  for (const k of keys) {
    if (!k.expiration) continue;
    const t = Date.parse(k.expiration);
    if (t < Date.now()) {
      if (k.permissions.length > 0) {
        issues.push({
          key: `key-${k.accessKeyId}`,
          icon: <ShieldAlert />,
          severity: 'warn',
          title: `Key ${k.name || k.accessKeyId} has expired`,
          detail: `It still has access listed on ${plural(k.permissions.length, 'bucket')}. Delete it or extend its expiration.`,
          to: '/access',
        });
      }
    } else if (t < soon) {
      const days = Math.ceil((t - Date.now()) / 86400000);
      issues.push({
        key: `key-${k.accessKeyId}`,
        icon: <Clock />,
        severity: 'warn',
        title: `Key ${k.name || k.accessKeyId} expires in ${plural(days, 'day')}`,
        detail: 'Applications using it will lose access when it expires.',
        to: '/access',
      });
    }
  }
  return issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'danger' ? -1 : 1));
}

function Attention({ issues, ready }: { issues: Issue[]; ready: boolean }) {
  return (
    <section aria-labelledby="attention-heading">
      <h2 id="attention-heading" className="type-heading text-[15px]">Needs attention</h2>
      {!ready ? (
        <p className="mt-3 text-[13px] text-[var(--muted-foreground)]">Checking cluster, quotas and keys…</p>
      ) : issues.length === 0 ? (
        <div className="mt-3 flex items-start gap-3 rounded-md border border-[var(--border)] bg-[var(--card)] px-4 py-3.5">
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ok)]" />
          <div>
            <p className="text-[13.5px] font-medium">Nothing to look at</p>
            <p className="text-[13px] text-[var(--muted-foreground)]">
              All nodes are up, partitions are replicated, no bucket is near its quota and no key is about to expire.
            </p>
          </div>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--card)]">
          {issues.map((i) => (
            <li key={i.key}>
              <Link
                to={i.to}
                className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-sunken)] focus-visible:bg-[var(--surface-sunken)] focus-visible:outline-none"
              >
                <span
                  className={cn(
                    'mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4',
                    i.severity === 'danger' ? 'text-[var(--destructive)]' : 'text-[var(--warn)]',
                  )}
                >
                  {i.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-medium">{i.title}</span>
                  <span className="block text-[13px] text-[var(--muted-foreground)]">{i.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------------ largest list

function LargestBuckets({ buckets, total }: { buckets: Bucket[]; total: number }) {
  const rows = buckets.slice(0, LARGEST_ROWS);
  const max = Math.max(...rows.map((b) => b.size ?? 0), 1);
  return (
    <section aria-labelledby="largest-heading" className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="largest-heading" className="type-heading text-[15px]">Largest buckets</h2>
        <Link to="/buckets" className="text-[13px] text-[var(--muted-foreground)] underline decoration-[var(--input)] underline-offset-4 hover:text-[var(--foreground)] hover:decoration-[var(--signal)]">
          All {formatCount(buckets.length)} buckets
        </Link>
      </div>
      <table className="mt-3 w-full text-[13.5px]">
        <thead className="sr-only">
          <tr>
            <th>Bucket</th>
            <th>Share of stored data</th>
            <th>Objects</th>
            <th>Size</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => {
            const size = b.size ?? 0;
            const share = total > 0 ? (size / total) * 100 : 0;
            return (
              <tr key={b.name} className="border-b border-[var(--border)] last:border-0">
                <td className="max-w-0 py-2.5 pr-4 sm:w-[38%]">
                  <Link to={`/buckets/${b.name}/objects`} className="block truncate font-medium hover:underline hover:decoration-[var(--signal)] hover:decoration-2 hover:underline-offset-4">
                    {b.name}
                  </Link>
                </td>
                <td className="hidden py-2.5 pr-4 sm:table-cell">
                  <div className="flex items-center gap-2">
                    <div className="h-2 flex-1 rounded-[1px] bg-[var(--accent)]">
                      <div className="h-2 rounded-[1px] bg-[var(--foreground)]" style={{ width: `${Math.max((size / max) * 100, size > 0 ? 1 : 0)}%` }} />
                    </div>
                    <span className="tabular w-11 text-right text-[12px] text-[var(--muted-foreground)]">{share < 0.1 && share > 0 ? '<0.1' : share.toFixed(1)}%</span>
                  </div>
                </td>
                <td className="tabular whitespace-nowrap py-2.5 pr-4 text-right text-[var(--muted-foreground)]">
                  {b.objectCount != null ? plural(b.objectCount, 'object') : ''}
                </td>
                <td className="tabular whitespace-nowrap py-2.5 text-right font-medium">{formatBytes(size, 1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

// --------------------------------------------------------------------- page

export function Dashboard() {
  const perms = usePermissions();
  const { metrics: metricsQuery, buckets: bucketsQuery, health: healthQuery, isLoading } = useDashboardData();
  const statusQuery = useQuery({
    queryKey: queryKeys.cluster.status(),
    queryFn: garageApi.getClusterStatus,
    enabled: perms.hasClusterPerm('cluster.status'),
    staleTime: 60 * 1000,
    retry: false,
  });
  const keysQuery = useQuery({
    queryKey: queryKeys.accessKeys.list(),
    queryFn: accessApi.listKeys,
    enabled: perms.hasClusterPerm('key.list'),
    retry: false,
  });

  const metrics = metricsQuery.data;
  const health = healthQuery.data ?? null;
  const nodes = useMemo(() => statusQuery.data?.nodes ?? [], [statusQuery.data]);
  const buckets = useMemo(
    () => sortItems(bucketsQuery.data ?? [], { column: 'size', direction: 'desc' }, { size: (b) => b.size ?? 0 }),
    [bucketsQuery.data],
  );
  const issues = useMemo(
    () => collectIssues(health, nodes, buckets, keysQuery.data ?? []),
    [health, nodes, buckets, keysQuery.data],
  );
  const zoneCount = new Set(nodes.filter((n) => n.role).map((n) => n.role!.zone)).size;
  const storageNodes = nodes.filter((n) => n.role).length;

  const subtitle = statusQuery.data
    ? `Layout version ${statusQuery.data.layoutVersion}, ${plural(storageNodes, 'storage node')} in ${plural(zoneCount, 'zone')}.`
    : health
      ? `${health.storageNodesUp} of ${health.storageNodes} storage nodes up.`
      : undefined;

  return (
    <div className="pb-12">
      <PageHeader title="Overview" subtitle={subtitle} />

      {isLoading ? (
        <div className="px-6 py-16 text-[13.5px] text-[var(--muted-foreground)] lg:px-8">Reading cluster state…</div>
      ) : (
        <div className="space-y-8">
          {nodes.length > 0 && <CapacityStrip nodes={nodes} />}

          <Figures
            items={[
              {
                label: 'Stored in buckets',
                value: metrics ? formatBytes(metrics.totalSize, 1) : '–',
                detail: 'Before replication',
              },
              { label: 'Objects', value: metrics ? formatCount(metrics.objectCount) : '–' },
              { label: 'Buckets', value: formatCount(buckets.length) },
              health
                ? {
                    label: 'Partitions fully replicated',
                    value: `${health.partitionsAllOk} of ${health.partitions}`,
                    detail: health.partitionsQuorum === health.partitions ? 'All have quorum' : `${health.partitions - health.partitionsQuorum} without quorum`,
                    tone: health.partitionsAllOk < health.partitions ? 'warn' : undefined,
                  }
                : { label: 'Partitions', value: '–' },
            ]}
          />

          <div className="grid gap-8 px-6 lg:px-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            {buckets.length > 0 ? (
              <LargestBuckets buckets={buckets} total={metrics?.totalSize ?? 0} />
            ) : (
              <EmptyState
                icon={<Database />}
                title="No buckets yet"
                description="Create a bucket to start storing objects."
                action={<Link to="/buckets" className="text-[13.5px] font-medium underline decoration-[var(--signal)] decoration-2 underline-offset-4">Go to buckets</Link>}
              />
            )}
            <Attention issues={issues} ready={!healthQuery.isLoading && !statusQuery.isLoading && !keysQuery.isLoading} />
          </div>
        </div>
      )}
    </div>
  );
}
