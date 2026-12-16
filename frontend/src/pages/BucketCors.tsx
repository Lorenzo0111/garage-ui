import { useState } from 'react';
import { useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Pencil, Plus, Share2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { bucketConfigApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-client';
import { corsToAwsJson } from '@/lib/s3-config';
import { useBucketCan } from '@/hooks/usePermissions';
import { useBuckets } from '@/hooks/useApi';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageBody, Section } from '@/components/ui/section';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ConfigError } from '@/components/bucket-config/config-error';
import { CliExport } from '@/components/bucket-config/cli-export';
import { CorsRuleDialog } from '@/components/bucket-config/CorsRuleDialog';
import type { CorsRule } from '@/types';

function Values({ label, values, mono = true }: { label: string; values?: string[]; mono?: boolean }) {
  if (!values || values.length === 0) return null;
  return (
    <div className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-3 py-1.5 text-[13px]">
      <dt className="text-[var(--muted-foreground)]">{label}</dt>
      <dd className="flex flex-wrap gap-1">
        {values.map((v) => (
          <span key={v} className={mono ? 'rounded-[3px] bg-[var(--surface-sunken)] px-1.5 font-mono text-[12.5px]' : ''}>
            {v}
          </span>
        ))}
      </dd>
    </div>
  );
}

export function BucketCors() {
  const { bucketName = '' } = useParams<{ bucketName: string }>();
  const queryClient = useQueryClient();
  const canBucket = useBucketCan();
  const { data: buckets = [] } = useBuckets();
  const canEdit = canBucket(buckets.find((b) => b.name === bucketName), 'bucket.update');

  const query = useQuery({
    queryKey: queryKeys.buckets.cors(bucketName),
    queryFn: () => bucketConfigApi.getCors(bucketName),
    retry: false,
  });
  const rules = query.data ?? [];
  const save = useMutation({
    mutationFn: (next: CorsRule[]) => bucketConfigApi.putCors(bucketName, next),
    onSuccess: (saved) => queryClient.setQueryData(queryKeys.buckets.cors(bucketName), saved),
  });

  const [editing, setEditing] = useState<{ index: number | null; rule?: CorsRule } | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  return (
    <PageBody>
      <Section
        title="Cross-origin access (CORS)"
        description={
          <>
            <p>Browsers block pages on other sites from reading this bucket unless a rule allows their origin.</p>
            <p>You need a rule to upload from a web app with presigned URLs, or to load fonts and scripts from the bucket on another domain.</p>
          </>
        }
        actions={
          rules.length > 0 && (
            <CliExport
              title="CORS rules as CLI input"
              command={`aws s3api put-bucket-cors --bucket ${bucketName} \\\n  --cors-configuration file://cors.json --endpoint-url <garage-s3-endpoint>`}
              json={corsToAwsJson(rules)}
            />
          )
        }
      >
        {query.isLoading ? (
          <p className="text-[13.5px] text-[var(--muted-foreground)]">Reading CORS rules…</p>
        ) : query.isError ? (
          <ConfigError error={query.error} bucket={bucketName} what="CORS rules" />
        ) : rules.length === 0 ? (
          <EmptyState
            icon={<Share2 />}
            title="No CORS rules"
            description="Only same-origin pages and non-browser clients can use this bucket. That is the safe default."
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
            <ol className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--card)]">
              {rules.map((r, i) => (
                <li key={i} className="flex gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 text-[13.5px] font-medium">
                      {r.allowedOrigins.includes('*') ? 'Any site' : r.allowedOrigins.length === 1 ? r.allowedOrigins[0] : `${r.allowedOrigins.length} origins`}
                      <span className="font-normal text-[var(--muted-foreground)]"> can {r.allowedMethods.join(', ')}</span>
                    </div>
                    <dl>
                      <Values label="Origins" values={r.allowedOrigins} />
                      <Values label="Request headers" values={r.allowedHeaders} />
                      <Values label="Readable headers" values={r.exposeHeaders} />
                      {r.maxAgeSeconds ? <Values label="Cached for" values={[`${r.maxAgeSeconds} s`]} mono={false} /> : null}
                    </dl>
                  </div>
                  {canEdit && (
                    <DropdownMenu>
                      <DropdownMenuTrigger>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for CORS rule ${i + 1}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setEditing({ index: i, rule: r })}>
                          <Pencil /> Edit rule
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-[var(--destructive)] [&_svg]:!text-[var(--destructive)]" onClick={() => setDeleteIndex(i)}>
                          <Trash2 /> Delete rule
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              ))}
            </ol>
            {canEdit && (
              <Button variant="secondary" onClick={() => setEditing({ index: null })}>
                <Plus /> Add rule
              </Button>
            )}
          </div>
        )}
      </Section>

      {editing && (
        <CorsRuleDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          initial={editing.rule}
          onSubmit={async (rule) => {
            const next = [...rules];
            if (editing.index != null) next[editing.index] = rule;
            else next.push(rule);
            await save.mutateAsync(next);
            toast.success(editing.index != null ? 'CORS rule saved' : 'CORS rule added');
            setEditing(null);
          }}
        />
      )}

      <ConfirmDialog
        open={deleteIndex !== null}
        onOpenChange={(o) => !o && setDeleteIndex(null)}
        title="Delete this CORS rule?"
        description="Pages on the origins it allowed will be blocked by the browser."
        confirmLabel="Delete rule"
        loading={save.isPending}
        onConfirm={async () => {
          if (deleteIndex === null) return;
          await save.mutateAsync(rules.filter((_, j) => j !== deleteIndex));
          toast.success('CORS rule deleted');
          setDeleteIndex(null);
        }}
      />
    </PageBody>
  );
}
