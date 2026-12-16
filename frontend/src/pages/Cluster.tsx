import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, X } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { Figures } from '@/components/ui/figures';
import { PageBody, Section, Notice } from '@/components/ui/section';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { garageApi } from '@/lib/api';
import { formatBytes } from '@/lib/file-utils';
import { cn } from '@/lib/utils';
import { useCapabilities } from '@/hooks/useCapabilities';
import type { ClusterNode, FreeSpaceInfo } from '@/types';
import { queryKeys } from '@/lib/query-client';

function formatAgo(seconds?: number | null) {
  if (seconds == null) return 'never';
  if (seconds < 90) return `${seconds}s ago`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 129600) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} days ago`;
}

function NodeState({ node }: { node: ClusterNode }) {
  const [label, color] = !node.isUp
    ? ['Down', 'var(--destructive)']
    : node.draining
      ? ['Draining', 'var(--warn)']
      : ['Up', 'var(--ok)'];
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}

function DiskMeter({ disk }: { disk?: FreeSpaceInfo }) {
  if (!disk || !disk.total) return <span className="text-[var(--muted-foreground)]">–</span>;
  const used = disk.total - disk.available;
  const pct = (used / disk.total) * 100;
  return (
    <div className="min-w-[8rem]">
      <div className="tabular text-[12.5px]">
        {formatBytes(used, 1)} <span className="text-[var(--muted-foreground)]">of {formatBytes(disk.total, 1)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-[1px] bg-[var(--input)]" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Disk used">
        <div
          className="h-full"
          style={{ width: `${pct}%`, background: pct > 90 ? 'var(--destructive)' : pct > 75 ? 'var(--warn)' : 'var(--foreground)' }}
        />
      </div>
    </div>
  );
}

export function Cluster() {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const { data: capabilities } = useCapabilities();
  const features = capabilities?.features;

  const { data: health, isLoading: healthLoading } = useQuery({
    queryKey: queryKeys.cluster.health(),
    queryFn: () => garageApi.getClusterHealth(),
    refetchInterval: 10000,
  });
  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: queryKeys.cluster.status(),
    queryFn: () => garageApi.getClusterStatus(),
    refetchInterval: 15000,
  });
  const { data: statistics } = useQuery({
    queryKey: queryKeys.cluster.statistics(),
    queryFn: () => garageApi.getClusterStatistics(),
    refetchInterval: 30000,
    enabled: features?.clusterStatistics !== false,
  });
  const { data: nodeInfo, isLoading: nodeInfoLoading } = useQuery({
    queryKey: ['node-info', selectedNodeId],
    queryFn: () => garageApi.getNodeInfo(selectedNodeId!),
    enabled: features?.nodeInfo !== false && !!selectedNodeId,
  });
  const { data: nodeStats } = useQuery({
    queryKey: ['node-statistics', selectedNodeId],
    queryFn: () => garageApi.getNodeStatistics(selectedNodeId!),
    enabled: features?.nodeStatistics !== false && !!selectedNodeId,
  });

  if (healthLoading || statusLoading) {
    return (
      <div>
        <PageHeader title="Cluster" />
        <div className="flex min-h-[300px] items-center justify-center gap-2 text-[13.5px] text-[var(--muted-foreground)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading cluster status…
        </div>
      </div>
    );
  }

  const nodes = [...(status?.nodes ?? [])].sort(
    (a, b) => Number(a.isUp) - Number(b.isUp) || (a.role?.zone ?? '').localeCompare(b.role?.zone ?? '') || (a.hostname ?? a.id).localeCompare(b.hostname ?? b.id),
  );
  const healthy =
    health &&
    health.storageNodesUp === health.storageNodes &&
    health.partitionsAllOk === health.partitions &&
    health.connectedNodes === health.knownNodes;
  const quorum = health ? health.partitionsQuorum === health.partitions : false;
  const summary = !health
    ? 'Health unknown'
    : healthy
      ? 'Healthy. Every node is up and every partition is fully replicated.'
      : quorum
        ? 'Degraded. Data is readable and writable, but some copies are missing.'
        : 'Unavailable. Some partitions have lost quorum, so part of the data cannot be read or written.';
  const selected = nodes.find((n) => n.id === selectedNodeId);
  // Replies are keyed by node ID; a single-node reply is taken as-is in case
  // Garage normalises the ID differently from the status listing.
  const pick = <T,>(m?: Record<string, T>) => {
    if (!m || !selectedNodeId) return undefined;
    const vals = Object.values(m);
    return m[selectedNodeId] ?? (vals.length === 1 ? vals[0] : undefined);
  };
  const info = pick(nodeInfo?.success);
  const infoError = pick(nodeInfo?.error);
  const stats = pick(nodeStats?.success);
  const zones = new Set(nodes.map((n) => n.role?.zone).filter(Boolean));

  return (
    <div>
      <PageHeader title="Cluster" subtitle={summary} />
      <Figures
        items={[
          { label: 'Nodes connected', value: `${health?.connectedNodes ?? 0} of ${health?.knownNodes ?? 0}`, tone: health && health.connectedNodes < health.knownNodes ? 'warn' : undefined },
          { label: 'Storage nodes up', value: `${health?.storageNodesUp ?? 0} of ${health?.storageNodes ?? 0}`, detail: `${zones.size} zone${zones.size === 1 ? '' : 's'}`, tone: health && health.storageNodesUp < health.storageNodes ? 'warn' : undefined },
          { label: 'Partitions fully replicated', value: `${health?.partitionsAllOk ?? 0} of ${health?.partitions ?? 0}`, detail: `${health?.partitionsQuorum ?? 0} with quorum`, tone: health && health.partitionsAllOk < health.partitions ? 'warn' : undefined },
          { label: 'Layout version', value: String(status?.layoutVersion ?? 0) },
        ]}
      />

      <PageBody>
        <div>
          <h2 className="type-heading text-[17px]">Nodes</h2>
          <p className="mt-0.5 text-[13px] text-[var(--muted-foreground)]">Select a node to see its build and runtime statistics.</p>
          <div className="mt-3 overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--card)]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Status</TableHead>
                  <TableHead>Node</TableHead>
                  <TableHead>Zone</TableHead>
                  <TableHead>Capacity</TableHead>
                  <TableHead>Data disk</TableHead>
                  <TableHead className="hidden xl:table-cell">Metadata disk</TableHead>
                  <TableHead className="hidden lg:table-cell">Version</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {nodes.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-[var(--muted-foreground)]">
                      Garage reported no nodes. Check that the admin API token is valid.
                    </TableCell>
                  </TableRow>
                )}
                {nodes.map((node) => (
                  <TableRow
                    key={node.id}
                    className={cn('cursor-pointer', selectedNodeId === node.id && 'bg-[var(--accent)] shadow-[inset_3px_0_0_var(--signal)]', !node.isUp && 'hatch-muted')}
                    onClick={() => setSelectedNodeId(node.id === selectedNodeId ? null : node.id)}
                  >
                    <TableCell>
                      <NodeState node={node} />
                      {!node.isUp && <div className="mt-0.5 text-[12px] text-[var(--muted-foreground)]">seen {formatAgo(node.lastSeenSecsAgo)}</div>}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                        aria-pressed={selectedNodeId === node.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(node.id === selectedNodeId ? null : node.id);
                        }}
                      >
                        <div className="font-medium">{node.hostname || 'unnamed'}</div>
                        <div className="font-mono text-[12px] text-[var(--muted-foreground)]">
                          {node.id.slice(0, 16)}
                          {node.addr ? `  ${node.addr}` : ''}
                        </div>
                      </button>
                    </TableCell>
                    <TableCell>{node.role?.zone ?? <span className="text-[var(--muted-foreground)]">No role</span>}</TableCell>
                    <TableCell className="tabular">
                      {node.role ? (node.role.capacity ? formatBytes(node.role.capacity, 1) : 'Gateway') : '–'}
                    </TableCell>
                    <TableCell>
                      <DiskMeter disk={node.dataPartition} />
                    </TableCell>
                    <TableCell className="hidden xl:table-cell">
                      <DiskMeter disk={node.metadataPartition} />
                    </TableCell>
                    <TableCell className="hidden font-mono text-[12.5px] lg:table-cell">{node.garageVersion ?? '–'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        {selected && (
          <Section
            title={selected.hostname || selected.id.slice(0, 16)}
            description={selected.role?.tags?.length ? `Tags: ${selected.role.tags.join(', ')}` : 'Details reported by the node itself.'}
            actions={
              <Button variant="ghost" size="sm" onClick={() => setSelectedNodeId(null)}>
                <X /> Close
              </Button>
            }
          >
            {features?.nodeInfo === false ? (
              <Notice tone="info">Per-node details need Garage v2.0 or later.</Notice>
            ) : nodeInfoLoading ? (
              <p className="text-[13.5px] text-[var(--muted-foreground)]">Asking the node…</p>
            ) : infoError ? (
              <Notice tone="danger">The node did not answer: {infoError}</Notice>
            ) : info ? (
              <dl className="grid max-w-3xl gap-x-6 gap-y-2.5 text-[13.5px] sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="text-[var(--muted-foreground)]">Node ID</dt>
                <dd className="break-all font-mono text-[12.5px]">{info.nodeId}</dd>
                <dt className="text-[var(--muted-foreground)]">Garage</dt>
                <dd className="font-mono text-[12.5px]">{info.garageVersion}</dd>
                <dt className="text-[var(--muted-foreground)]">Rust</dt>
                <dd className="font-mono text-[12.5px]">{info.rustVersion}</dd>
                <dt className="text-[var(--muted-foreground)]">Metadata engine</dt>
                <dd className="font-mono text-[12.5px]">{info.dbEngine}</dd>
                {info.garageFeatures && info.garageFeatures.length > 0 && (
                  <>
                    <dt className="text-[var(--muted-foreground)]">Build features</dt>
                    <dd className="font-mono text-[12.5px]">{info.garageFeatures.join(', ')}</dd>
                  </>
                )}
              </dl>
            ) : null}
            {stats?.freeform && (
              <pre className="mt-5 max-h-[420px] overflow-auto rounded-md border border-[var(--border)] bg-[var(--muted)] p-4 font-mono text-[12px] leading-5">
                {stats.freeform}
              </pre>
            )}
          </Section>
        )}

        <Section title="Cluster statistics" description="Garage's own report on storage and data distribution, as printed by garage stats.">
          {features?.clusterStatistics === false ? (
            <Notice tone="info">Cluster statistics need Garage v2.0 or later.</Notice>
          ) : statistics?.freeform ? (
            <pre className="max-h-[480px] overflow-auto rounded-md border border-[var(--border)] bg-[var(--card)] p-4 font-mono text-[12px] leading-5">
              {statistics.freeform}
            </pre>
          ) : (
            <p className="text-[13.5px] text-[var(--muted-foreground)]">Garage has not reported statistics yet.</p>
          )}
        </Section>
      </PageBody>
    </div>
  );
}
