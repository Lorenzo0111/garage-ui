import { useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eraser, PackageCheck, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { apiError, bucketConfigApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-client';
import { formatBytes, formatRelativeTime } from '@/lib/file-utils';
import { useBucketCan } from '@/hooks/usePermissions';
import { useBuckets } from '@/hooks/useApi';
import { Button } from '@/components/ui/button';
import { Select, SelectOption } from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice, PageBody, Section } from '@/components/ui/section';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { MultipartUpload } from '@/types';

const AGES = [
  { value: String(3600), label: 'an hour' },
  { value: String(86400), label: 'a day' },
  { value: String(7 * 86400), label: 'a week' },
  { value: String(30 * 86400), label: '30 days' },
  { value: '0', label: 'any age (all of them)' },
];

export function BucketUploads() {
  const { bucketName = '' } = useParams<{ bucketName: string }>();
  const queryClient = useQueryClient();
  const canBucket = useBucketCan();
  const { data: buckets = [] } = useBuckets();
  const bucket = buckets.find((b) => b.name === bucketName);
  const canAbort = canBucket(bucket, 'object.delete');
  const canCleanup = canBucket(bucket, 'bucket.cleanup_uploads');

  const query = useQuery({
    queryKey: queryKeys.buckets.uploads(bucketName),
    queryFn: () => bucketConfigApi.listUploads(bucketName),
    retry: false,
    refetchOnMount: 'always',
  });
  const uploads = query.data ?? [];
  const totalBytes = uploads.reduce((s, u) => s + u.size, 0);
  const fetchedAt = query.dataUpdatedAt;

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.buckets.uploads(bucketName) });
    queryClient.invalidateQueries({ queryKey: queryKeys.buckets.detail(bucketName) });
  };

  const [abortTarget, setAbortTarget] = useState<MultipartUpload | null>(null);
  const abort = useMutation({
    mutationFn: (key: string) => bucketConfigApi.abortUpload(bucketName, key),
    onSuccess: (_, key) => {
      toast.success(`Upload of ${key} aborted`);
      invalidate();
    },
  });

  const [age, setAge] = useState(String(86400));
  const [cleanupOpen, setCleanupOpen] = useState(false);
  const cleanup = useMutation({
    mutationFn: () => bucketConfigApi.cleanupUploads(bucketName, Number(age)),
    onSuccess: (n) => {
      toast.success(n === 0 ? 'No upload was old enough to abort' : `${n} upload${n === 1 ? '' : 's'} aborted`);
      invalidate();
    },
  });
  const olderCount = uploads.filter((u) => fetchedAt - Date.parse(u.initiated) >= Number(age) * 1000).length;

  return (
    <PageBody>
      <Section
        title="Incomplete uploads"
        description={
          <>
            <p>
              Large files are uploaded in parts. When a client stops before finishing, the parts stay on disk, count towards the
              bucket's size, and are invisible in the object list.
            </p>
            <p>Aborting an upload frees its space. A client still sending parts will see its upload fail.</p>
          </>
        }
        actions={
          <Button variant="secondary" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}>
            <RefreshCw className={query.isFetching ? 'animate-spin' : undefined} /> Refresh
          </Button>
        }
      >
        {query.isLoading ? (
          <p className="text-[13.5px] text-[var(--muted-foreground)]">Listing incomplete uploads…</p>
        ) : query.isError ? (
          <Notice tone="danger" title="Could not list incomplete uploads">
            <p>{apiError(query.error).message}</p>
          </Notice>
        ) : uploads.length === 0 ? (
          <EmptyState icon={<PackageCheck />} title="No incomplete uploads" description="Every upload to this bucket has either finished or been aborted." />
        ) : (
          <div className="space-y-4">
            <p className="text-[13.5px]">
              <span className="font-medium">{uploads.length} unfinished upload{uploads.length === 1 ? '' : 's'}</span>
              <span className="text-[var(--muted-foreground)]"> holding {formatBytes(totalBytes, 1)}.</span>
            </p>
            <div className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--card)]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Object key</TableHead>
                    <TableHead>Started</TableHead>
                    <TableHead className="text-right">Uploaded so far</TableHead>
                    <TableHead className="w-[100px]"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {uploads.map((u) => (
                    <TableRow key={u.uploadId}>
                      <TableCell className="max-w-[420px] truncate font-mono text-[12.5px]" title={u.key}>{u.key}</TableCell>
                      <TableCell className="whitespace-nowrap" title={new Date(u.initiated).toLocaleString()}>
                        {formatRelativeTime(new Date(u.initiated))}
                      </TableCell>
                      <TableCell className="tabular whitespace-nowrap text-right">{formatBytes(u.size, 1)}</TableCell>
                      <TableCell className="py-1 text-right">
                        {canAbort && (
                          <Button variant="ghost" size="sm" onClick={() => setAbortTarget(u)}>
                            Abort
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {canCleanup && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--border)] px-4 py-3 text-[13.5px]">
                <Eraser className="h-4 w-4 text-[var(--muted-foreground)]" />
                <span>Abort every upload started more than</span>
                <Select value={age} onChange={setAge} className="w-48">
                  {AGES.map((a) => (
                    <SelectOption key={a.value} value={a.value}>
                      {a.label}
                    </SelectOption>
                  ))}
                </Select>
                <span>ago</span>
                <Button variant="secondary" size="sm" className="ml-auto" disabled={olderCount === 0} onClick={() => setCleanupOpen(true)}>
                  Abort {olderCount} upload{olderCount === 1 ? '' : 's'}
                </Button>
              </div>
            )}
            <p className="text-[12.5px] text-[var(--muted-foreground)]">
              To do this automatically, add a lifecycle rule that aborts unfinished uploads.
            </p>
          </div>
        )}
      </Section>

      <ConfirmDialog
        open={!!abortTarget}
        onOpenChange={(o) => !o && setAbortTarget(null)}
        title="Abort this upload?"
        description={
          abortTarget && (
            <>
              The parts already sent for <span className="font-mono text-[var(--foreground)]">{abortTarget.key}</span> ({formatBytes(abortTarget.size, 1)}) are deleted. Any other unfinished upload of the same key is aborted too.
            </>
          )
        }
        confirmLabel="Abort upload"
        loading={abort.isPending}
        onConfirm={async () => {
          if (!abortTarget) return;
          await abort.mutateAsync(abortTarget.key).catch(() => {});
          setAbortTarget(null);
        }}
      />
      <ConfirmDialog
        open={cleanupOpen}
        onOpenChange={setCleanupOpen}
        title={`Abort ${olderCount} upload${olderCount === 1 ? '' : 's'}?`}
        description="Their parts are deleted from disk. Clients still sending those uploads will see them fail."
        confirmLabel="Abort uploads"
        loading={cleanup.isPending}
        onConfirm={async () => {
          await cleanup.mutateAsync().catch(() => {});
          setCleanupOpen(false);
        }}
      />
    </PageBody>
  );
}
