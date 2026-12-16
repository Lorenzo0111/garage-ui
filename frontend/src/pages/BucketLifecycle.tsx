import { useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { bucketConfigApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-client';
import { lifecycleToAwsJson, describeActions, describeScope } from '@/lib/s3-config';
import { useBucketCan } from '@/hooks/usePermissions';
import { useBuckets } from '@/hooks/useApi';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { EmptyState } from '@/components/ui/empty-state';
import { PageBody, Section } from '@/components/ui/section';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ConfigError } from '@/components/bucket-config/config-error';
import { CliExport } from '@/components/bucket-config/cli-export';
import { LifecycleRuleDialog } from '@/components/bucket-config/LifecycleRuleDialog';
import type { LifecycleRule } from '@/types';

export function BucketLifecycle() {
  const { bucketName = '' } = useParams<{ bucketName: string }>();
  const queryClient = useQueryClient();
  const canBucket = useBucketCan();
  const { data: buckets = [] } = useBuckets();
  const bucket = buckets.find((b) => b.name === bucketName);
  const canEdit = canBucket(bucket, 'bucket.update');

  const query = useQuery({
    queryKey: queryKeys.buckets.lifecycle(bucketName),
    queryFn: () => bucketConfigApi.getLifecycle(bucketName),
    retry: false,
  });
  const rules = query.data ?? [];

  const save = useMutation({
    mutationFn: (next: LifecycleRule[]) => bucketConfigApi.putLifecycle(bucketName, next),
    onSuccess: (saved) => queryClient.setQueryData(queryKeys.buckets.lifecycle(bucketName), saved),
  });

  const [editing, setEditing] = useState<{ index: number | null; rule?: LifecycleRule } | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const replace = async (next: LifecycleRule[], message: string) => {
    await save.mutateAsync(next);
    toast.success(message);
  };

  const onSubmitRule = async (rule: LifecycleRule) => {
    const next = [...rules];
    if (editing?.index != null) next[editing.index] = rule;
    else next.push(rule);
    await replace(next, editing?.index != null ? 'Rule saved' : 'Rule added');
    setEditing(null);
  };

  return (
    <PageBody>
      <Section
        title="Lifecycle rules"
        description={
          <>
            <p>Delete objects automatically once they reach a certain age or date, and clean up uploads that were never finished.</p>
            <p>Garage checks these rules once a day. Deleted objects cannot be recovered: this bucket has no versioning.</p>
          </>
        }
        actions={
          rules.length > 0 && (
            <CliExport
              title="Lifecycle rules as CLI input"
              command={`aws s3api put-bucket-lifecycle-configuration --bucket ${bucketName} \\\n  --lifecycle-configuration file://lifecycle.json --endpoint-url <garage-s3-endpoint>`}
              json={lifecycleToAwsJson(rules)}
            />
          )
        }
      >
        {query.isLoading ? (
          <p className="text-[13.5px] text-[var(--muted-foreground)]">Reading lifecycle rules…</p>
        ) : query.isError ? (
          <ConfigError error={query.error} bucket={bucketName} what="lifecycle rules" />
        ) : rules.length === 0 ? (
          <EmptyState
            icon={<CalendarClock />}
            title="No lifecycle rules"
            description="Objects stay until someone deletes them. Add a rule to expire backups, logs or temporary files on a schedule."
            action={
              canEdit && (
                <Button onClick={() => setEditing({ index: null })}>
                  <Plus /> Add rule
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--card)]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[72px]">Active</TableHead>
                    <TableHead>Rule</TableHead>
                    <TableHead>Applies to</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead className="w-[52px]"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rules.map((r, i) => (
                    <TableRow key={r.id || i} className={r.enabled ? undefined : 'text-[var(--muted-foreground)]'}>
                      <TableCell>
                        <Switch
                          checked={r.enabled}
                          disabled={!canEdit || save.isPending}
                          aria-label={`${r.enabled ? 'Pause' : 'Activate'} rule ${r.id}`}
                          onCheckedChange={(on) => {
                            const next = rules.map((x, j) => (j === i ? { ...x, enabled: on } : x));
                            replace(next, on ? `Rule ${r.id} is active` : `Rule ${r.id} is paused`).catch(() => {});
                          }}
                        />
                      </TableCell>
                      <TableCell className="font-mono text-[12.5px]">{r.id}</TableCell>
                      <TableCell>{describeScope(r)}</TableCell>
                      <TableCell>
                        {describeActions(r).map((a) => (
                          <div key={a}>{a}</div>
                        ))}
                      </TableCell>
                      <TableCell className="py-1">
                        {canEdit && (
                          <DropdownMenu>
                            <DropdownMenuTrigger>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for rule ${r.id}`}>
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setEditing({ index: i, rule: r })}>
                                <Pencil /> Edit rule
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-[var(--destructive)] [&_svg]:!text-[var(--destructive)]"
                                onClick={() => setDeleteIndex(i)}
                              >
                                <Trash2 /> Delete rule
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {canEdit && (
              <Button variant="secondary" onClick={() => setEditing({ index: null })}>
                <Plus /> Add rule
              </Button>
            )}
          </div>
        )}
      </Section>

      {editing && (
        <LifecycleRuleDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          initial={editing.rule}
          existingIds={rules.filter((_, j) => j !== editing.index).map((r) => r.id)}
          onSubmit={onSubmitRule}
        />
      )}

      <ConfirmDialog
        open={deleteIndex !== null}
        onOpenChange={(o) => !o && setDeleteIndex(null)}
        title={deleteIndex !== null ? `Delete rule ${rules[deleteIndex]?.id}?` : ''}
        description="Objects it would have expired will stay in the bucket."
        confirmLabel="Delete rule"
        loading={save.isPending}
        onConfirm={async () => {
          if (deleteIndex === null) return;
          await replace(rules.filter((_, j) => j !== deleteIndex), 'Rule deleted');
          setDeleteIndex(null);
        }}
      />
    </PageBody>
  );
}
