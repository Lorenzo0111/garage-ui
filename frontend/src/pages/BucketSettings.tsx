import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AlertTriangle } from 'lucide-react';
import { useForm, useWatch, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useBucket, useBuckets, useDeleteBucket, useUpdateBucketQuotas } from '@/hooks/useApi';
import { PageBody, Section } from '@/components/ui/section';
import { BucketAliases } from '@/components/bucket-config/BucketAliases';
import type { GarageBucketDetails } from '@/types';
import { useBucketCan } from '@/hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { DangerousConfirmDialog } from '@/components/ui/dangerous-confirm-dialog';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { formatBytes } from '@/lib/file-utils';
import { formatDate as formatDateUtil } from '@/lib/utils';
import {
  bytesToQuotaValue,
  quotaValueToBytes,
  QUOTA_UNIT_BYTES,
  type QuotaUnit,
} from '@/lib/quota-utils';

const formatBytesOrDash = (n?: number) => (n == null ? '–' : formatBytes(n));
const formatDateOrDash = (iso?: string) => (iso ? formatDateUtil(iso) : '–');

const quotaFormSchema = z
  .object({
    maxSizeEnabled: z.boolean(),
    maxSizeValue: z.string(),
    maxSizeUnit: z.enum(['MB', 'GB', 'TB']),
    maxObjectsEnabled: z.boolean(),
    maxObjectsValue: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.maxSizeEnabled) {
      const n = Number(data.maxSizeValue);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['maxSizeValue'],
          message: 'Enter a positive whole number',
        });
      }
    }
    if (data.maxObjectsEnabled) {
      const n = Number(data.maxObjectsValue);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['maxObjectsValue'],
          message: 'Enter a positive whole number',
        });
      }
    }
  });

type QuotaFormValues = z.infer<typeof quotaFormSchema>;

function deriveDefaults(quotas: { maxSize?: number; maxObjects?: number } | null | undefined): QuotaFormValues {
  const size = quotas?.maxSize;
  const objects = quotas?.maxObjects;
  if (size != null) {
    const { value, unit } = bytesToQuotaValue(size);
    return {
      maxSizeEnabled: true,
      maxSizeValue: String(value),
      maxSizeUnit: unit,
      maxObjectsEnabled: objects != null,
      maxObjectsValue: objects != null ? String(objects) : '',
    };
  }
  return {
    maxSizeEnabled: false,
    maxSizeValue: '',
    maxSizeUnit: 'GB',
    maxObjectsEnabled: objects != null,
    maxObjectsValue: objects != null ? String(objects) : '',
  };
}

export function BucketSettings() {
  const { bucketName = '' } = useParams<{ bucketName: string }>();
  const navigate = useNavigate();
  const { data: buckets = [], isLoading } = useBuckets();
  const bucket = buckets.find((b) => b.name === bucketName);
  const details = useBucket(bucketName).data as GarageBucketDetails | undefined;
  const deleteMutation = useDeleteBucket();
  const updateQuotasMutation = useUpdateBucketQuotas();
  const canBucket = useBucketCan();

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const defaults = useMemo(() => deriveDefaults(bucket?.quotas), [bucket?.quotas]);

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<QuotaFormValues>({
    resolver: zodResolver(quotaFormSchema),
    values: defaults,
  });

  // useWatch rather than watch(): same values, but compatible with React
  // Compiler memoization (watch() reads mutable form state during render).
  const watched = useWatch({ control });

  const currentSize = bucket?.size ?? 0;
  const currentObjects = bucket?.objectCount ?? 0;

  const newMaxSizeBytes =
    watched.maxSizeEnabled && watched.maxSizeUnit && watched.maxSizeValue !== '' && !Number.isNaN(Number(watched.maxSizeValue))
      ? quotaValueToBytes(Number(watched.maxSizeValue), watched.maxSizeUnit)
      : null;
  const newMaxObjects =
    watched.maxObjectsEnabled && watched.maxObjectsValue !== '' && !Number.isNaN(Number(watched.maxObjectsValue))
      ? Number(watched.maxObjectsValue)
      : null;

  const sizeBelowCurrent =
    newMaxSizeBytes !== null && bucket?.size != null && newMaxSizeBytes < currentSize;
  const objectsBelowCurrent =
    newMaxObjects !== null && bucket?.objectCount != null && newMaxObjects < currentObjects;

  if (isLoading) {
    return <PageBody className="text-[13.5px] text-[var(--muted-foreground)]">Loading…</PageBody>;
  }
  if (!bucket) {
    return (
      <PageBody>
        <EmptyState
          icon={<AlertTriangle />}
          tone="neutral"
          title="Bucket not found"
          description="No bucket has this name, or your account can't see it."
        />
      </PageBody>
    );
  }

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await deleteMutation.mutateAsync(bucket.name);
      navigate('/buckets');
    } catch {
      setDeleting(false);
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    const maxSize = values.maxSizeEnabled
      ? quotaValueToBytes(Number(values.maxSizeValue), values.maxSizeUnit)
      : null;
    const maxObjects = values.maxObjectsEnabled ? Number(values.maxObjectsValue) : null;
    await updateQuotasMutation.mutateAsync({ bucketName: bucket.name, maxSize, maxObjects });
  });

  return (
    <PageBody>
      <Section
        title="Names"
        description="Garage buckets have an internal ID and any number of names, called aliases. Clients address the bucket by name."
      >
        {details ? (
          <BucketAliases
            bucketName={bucket.name}
            details={details}
            canAdd={canBucket(bucket, 'bucket_alias.add')}
            canRemove={canBucket(bucket, 'bucket_alias.remove')}
          />
        ) : (
          <p className="text-[13.5px] text-[var(--muted-foreground)]">Loading names…</p>
        )}
      </Section>

      <Section
        title="Quotas"
        description="Garage rejects new writes once a quota is reached. Existing objects are never deleted to make room."
      >
        <form onSubmit={onSubmit} className="max-w-xl space-y-6">
          <div className="space-y-2">
            <Controller
              control={control}
              name="maxSizeEnabled"
              render={({ field }) => (
                <label className="flex items-center gap-2 text-[13.5px] font-medium">
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                  Limit total size
                </label>
              )}
            />
            <div className="flex gap-2">
              <Input
                type="number"
                min={1}
                step={1}
                aria-label="Maximum size"
                className="min-w-0 flex-1"
                disabled={!watched.maxSizeEnabled}
                {...register('maxSizeValue')}
              />
              <Controller
                control={control}
                name="maxSizeUnit"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onChange={(v) => field.onChange(v as QuotaUnit)}
                    disabled={!watched.maxSizeEnabled}
                    className="w-24"
                  >
                    {(Object.keys(QUOTA_UNIT_BYTES) as QuotaUnit[]).map((u) => (
                      <SelectOption key={u} value={u}>
                        {u}
                      </SelectOption>
                    ))}
                  </Select>
                )}
              />
            </div>
            <p className="text-[12.5px] text-[var(--muted-foreground)]">Currently {formatBytesOrDash(bucket.size)} stored.</p>
            {errors.maxSizeValue && <p className="text-[12.5px] text-[var(--destructive)]">{errors.maxSizeValue.message}</p>}
            {sizeBelowCurrent && (
              <p className="text-[12.5px] text-[var(--warn)]">
                The bucket already holds {formatBytes(currentSize)}, more than this limit. Every new write will be rejected.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Controller
              control={control}
              name="maxObjectsEnabled"
              render={({ field }) => (
                <label className="flex items-center gap-2 text-[13.5px] font-medium">
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                  Limit number of objects
                </label>
              )}
            />
            <Input
              type="number"
              min={1}
              step={1}
              aria-label="Maximum number of objects"
              disabled={!watched.maxObjectsEnabled}
              {...register('maxObjectsValue')}
            />
            <p className="text-[12.5px] text-[var(--muted-foreground)]">
              Currently {bucket.objectCount != null ? bucket.objectCount.toLocaleString() : '–'} objects.
            </p>
            {errors.maxObjectsValue && <p className="text-[12.5px] text-[var(--destructive)]">{errors.maxObjectsValue.message}</p>}
            {objectsBelowCurrent && (
              <p className="text-[12.5px] text-[var(--warn)]">
                The bucket already holds {currentObjects.toLocaleString()} objects, more than this limit. Every new write will be rejected.
              </p>
            )}
          </div>

          <div className="flex gap-2">
            <Button type="submit" disabled={!isDirty || isSubmitting}>
              Save quotas
            </Button>
            <Button type="button" variant="ghost" onClick={() => reset(defaults)} disabled={!isDirty || isSubmitting}>
              Discard changes
            </Button>
          </div>
        </form>
      </Section>

      <Section title="Details" description="Identifiers for scripts and the garage command line.">
        <dl className="grid max-w-2xl gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="text-[var(--muted-foreground)]">Bucket ID</dt>
          <dd className="break-all font-mono text-[12.5px]">{details?.id ?? '…'}</dd>
          <dt className="text-[var(--muted-foreground)]">Created</dt>
          <dd>{formatDateOrDash(bucket.creationDate)}</dd>
          <dt className="text-[var(--muted-foreground)]">Stored</dt>
          <dd>{formatBytesOrDash(bucket.size)} in {bucket.objectCount != null ? bucket.objectCount.toLocaleString() : '–'} objects</dd>
          <dt className="text-[var(--muted-foreground)]">Website hosting</dt>
          <dd>{bucket.websiteAccess ? `On, index ${bucket.websiteConfig?.indexDocument ?? ''}` : 'Off'}</dd>
          <dt className="text-[var(--muted-foreground)]">Keys with access</dt>
          <dd>{details ? details.keys.length : '…'}</dd>
        </dl>
      </Section>

      {canBucket(bucket, 'bucket.delete') && (
        <Section
          tone="danger"
          title="Delete bucket"
          description="Garage only deletes empty buckets. Remove every object and abort unfinished uploads first."
        >
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
            Delete {bucket.name}
          </Button>
        </Section>
      )}

      <DangerousConfirmDialog
        open={deleteOpen}
        onOpenChange={(o) => {
          if (!o && !deleting) setDeleteOpen(false);
        }}
        title={`Delete bucket "${bucket.name}"?`}
        description="This action cannot be undone."
        confirmationText={bucket.name}
        confirmLabel="Delete bucket"
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </PageBody>
  );
}
