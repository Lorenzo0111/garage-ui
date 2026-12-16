import { NavLink, Outlet, useParams } from 'react-router';
import { Copy, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { copyText } from '@/lib/clipboard';
import { formatBytes } from '@/lib/file-utils';
import { useBucket, useBuckets } from '@/hooks/useApi';
import { useBucketCan } from '@/hooks/usePermissions';
import { toast } from 'sonner';
import type { GarageBucketDetails } from '@/types';

interface TabSpec {
  to: string;
  label: string;
  perms?: string[];
}

const tabs: TabSpec[] = [
  { to: 'objects', label: 'Objects', perms: ['object.list'] },
  { to: 'permissions', label: 'Permissions', perms: ['permission.allow_bucket_key', 'permission.deny_bucket_key'] },
  { to: 'lifecycle', label: 'Lifecycle', perms: ['bucket.read'] },
  { to: 'cors', label: 'CORS', perms: ['bucket.read'] },
  { to: 'website', label: 'Website', perms: ['bucket.update'] },
  { to: 'uploads', label: 'Incomplete uploads', perms: ['object.list'] },
  { to: 'settings', label: 'Settings', perms: ['bucket.update'] },
];

export function BucketDetailShell() {
  const { bucketName = '' } = useParams<{ bucketName: string }>();
  const { data: buckets = [] } = useBuckets();
  const bucket = buckets.find((b) => b.name === bucketName);
  const details = useBucket(bucketName).data as GarageBucketDetails | undefined;
  const canBucket = useBucketCan();
  const visibleTabs = tabs.filter((t) => !t.perms || t.perms.every((p) => canBucket(bucket, p)));

  const otherNames = (details?.globalAliases ?? []).filter((a) => a !== bucketName);
  const quota = details?.quotas?.maxSize ?? null;

  const s3Url = `s3://${bucketName}`;
  const copyUrl = async () => {
    if (await copyText(s3Url)) toast.success(`Copied ${s3Url}`);
    else toast.error('The clipboard is not available in this browser.');
  };

  return (
    <div className="flex flex-col">
      <section className="px-6 pt-7 pb-5 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="type-display truncate text-[30px] leading-[1.1]">{bucketName}</h1>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-[var(--muted-foreground)]">
              {bucket?.size != null && (
                <span className="tabular">
                  {formatBytes(bucket.size)}
                  {quota ? ` of ${formatBytes(quota)}` : ''}
                </span>
              )}
              {bucket?.objectCount != null && (
                <span className="tabular">
                  {bucket.objectCount.toLocaleString()} {bucket.objectCount === 1 ? 'object' : 'objects'}
                </span>
              )}
              {bucket?.websiteAccess && <span>Serves a website</span>}
              {otherNames.length > 0 && (
                <span>
                  Also named <span className="font-mono text-[12.5px] text-[var(--foreground)]">{otherNames.join(', ')}</span>
                </span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="secondary" onClick={copyUrl}>
              <Copy /> Copy s3:// URL
            </Button>
            {canBucket(bucket, 'object.write') && (
              <Button variant="primary" onClick={() => document.dispatchEvent(new CustomEvent('bucket:upload'))}>
                <Upload /> Upload
              </Button>
            )}
          </div>
        </div>
      </section>

      <nav
        aria-label="Bucket sections"
        className="flex h-11 items-stretch overflow-x-auto border-b border-[var(--border)] px-4 lg:px-6 [scrollbar-width:none]"
      >
        {visibleTabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              cn(
                'relative -mb-px inline-flex shrink-0 items-center whitespace-nowrap border-b-2 px-3 text-[13.5px] font-medium transition-colors',
                'rounded-t-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]',
                isActive
                  ? 'border-[var(--signal)] text-[var(--foreground)]'
                  : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
              )
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>

      <div className="min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
