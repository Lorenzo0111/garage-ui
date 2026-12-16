import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router';
import { objectsApi } from '@/lib/api';
import { useBuckets } from '@/hooks/useApi';
import { useBucketCan } from '@/hooks/usePermissions';
import type { ObjectMetadata } from '@/types';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/section';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ObjectPreview } from '@/components/buckets/ObjectPreview';
import { CopyMoveDialog, type CopyMode } from '@/components/objects/CopyMoveDialog';
import { LinkDialog } from '@/components/objects/LinkDialog';
import { MetadataDialog } from '@/components/objects/MetadataDialog';
import { ArrowLeft, Copy, Download, FolderInput, Link2, Loader2, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { copyText } from '@/lib/clipboard';
import { downloadObject, formatBytes } from '@/lib/file-utils';
import { formatDate } from '@/lib/utils';

function Row({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-2.5">
      <dt className="text-[13px] text-[var(--muted-foreground)]">{label}</dt>
      <dd className={mono ? 'break-all font-mono text-[12.5px] leading-5' : 'break-words text-[13.5px]'}>{children}</dd>
    </div>
  );
}

export function ObjectDetailsView() {
  const navigate = useNavigate();
  const { bucketName, '*': encodedObjectKey } = useParams();
  const objectKey = encodedObjectKey ? decodeURIComponent(encodedObjectKey) : undefined;

  const { data: buckets = [] } = useBuckets();
  const bucket = buckets.find((b) => b.name === bucketName);
  const canBucket = useBucketCan();
  const canDelete = canBucket(bucket, 'object.delete');
  const canRead = canBucket(bucket, 'object.read');
  const canWrite = canBucket(bucket, 'object.write');

  const [copyMode, setCopyMode] = useState<CopyMode | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);
  const [reload, setReload] = useState(0);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // The fetch result is keyed by its target, so loading/error/metadata are all
  // derived: a result for a previous object is simply ignored, which also
  // protects against a slow response landing after navigation.
  const target = bucketName && objectKey ? `${bucketName}/${objectKey}` : null;
  const [result, setResult] = useState<{
    target: string;
    metadata?: ObjectMetadata;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!bucketName || !objectKey) return;
    const requestTarget = `${bucketName}/${objectKey}`;
    let stale = false;
    objectsApi
      .getMetadata(bucketName, objectKey)
      .then((data) => {
        if (!stale) setResult({ target: requestTarget, metadata: data });
      })
      .catch((err: unknown) => {
        if (!stale) {
          setResult({
            target: requestTarget,
            error: err instanceof Error ? err.message : 'Failed to load object metadata',
          });
        }
      });
    return () => {
      stale = true;
    };
  }, [bucketName, objectKey, reload]);

  const current = result && result.target === target ? result : null;
  const metadata = current?.metadata ?? null;
  const error = !target ? 'Bucket name and object key are required' : current?.error ?? null;
  const isLoading = Boolean(target) && !current;

  const parentPath = objectKey?.split('/').slice(0, -1).join('/') ?? '';
  const fileName = objectKey?.split('/').pop() || objectKey || '';
  const backHref = `/buckets/${bucketName}/objects${parentPath ? `?prefix=${encodeURIComponent(parentPath + '/')}` : ''}`;

  const copy = async (text: string, label = 'Copied') => {
    if (await copyText(text)) toast.success(label);
    else toast.error('The clipboard is not available in this browser.');
  };

  const handleDownload = () => {
    if (!bucketName || !objectKey) return;
    downloadObject(bucketName, objectKey);
  };

  const handleDelete = async () => {
    if (!bucketName || !objectKey) return;
    try {
      setDeleting(true);
      await objectsApi.delete(bucketName, objectKey);
      toast.success(`Deleted ${fileName}`);
      navigate(backHref);
    } catch {
      // error toast handled by axios interceptor
    } finally {
      setDeleting(false);
      setDeleteOpen(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-[var(--muted-foreground)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading object details…
      </div>
    );
  }

  if (error || !metadata) {
    return (
      <div className="space-y-4 px-6 py-6 lg:px-8">
        <Button variant="secondary" onClick={() => navigate(backHref)}>
          <ArrowLeft className="h-4 w-4" /> Back to folder
        </Button>
        <Notice tone="danger">{error || 'This object no longer exists. It may have been moved or deleted.'}</Notice>
      </div>
    );
  }

  const userMeta = Object.entries(metadata.metadata ?? {});

  return (
    <div className="space-y-6 px-6 py-6 lg:px-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Link
            to={backHref}
            className="inline-flex items-center gap-1.5 rounded-sm text-[13px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="font-mono">{parentPath ? `${parentPath}/` : bucketName}</span>
          </Link>
          <h2 className="type-heading mt-1.5 break-all text-[22px] leading-tight">{fileName}</h2>
          <p className="mt-1 text-[13.5px] tabular text-[var(--muted-foreground)]">
            {formatBytes(metadata.size)}, modified {formatDate(metadata.lastModified)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={handleDownload}>
            <Download className="h-4 w-4" /> Download
          </Button>
          <Button variant="secondary" onClick={() => setShareOpen(true)}>
            <Link2 className="h-4 w-4" /> Share link
          </Button>
          {(canWrite || canDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger>
                <Button variant="secondary" size="icon" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {canWrite && (
                  <>
                    <DropdownMenuItem onClick={() => setMetaOpen(true)}>
                      <Pencil className="h-4 w-4" /> Edit headers and metadata…
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setCopyMode('copy')}>
                      <Copy className="h-4 w-4" /> Copy…
                    </DropdownMenuItem>
                  </>
                )}
                {canWrite && canDelete && (
                  <DropdownMenuItem onClick={() => setCopyMode('move')}>
                    <FolderInput className="h-4 w-4" /> Move or rename…
                  </DropdownMenuItem>
                )}
                {canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-[var(--destructive)]" onClick={() => setDeleteOpen(true)}>
                      <Trash2 className="h-4 w-4" /> Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-label="Preview" className="min-w-0 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--card)]">
          {canRead && bucketName && objectKey ? (
            <ObjectPreview
              bucket={bucketName}
              objectKey={objectKey}
              size={metadata.size}
              contentType={metadata.contentType}
              onDownload={handleDownload}
            />
          ) : (
            <div className="px-5 py-10 text-center text-[13px] text-[var(--muted-foreground)]">
              Your account cannot read this object's contents.
            </div>
          )}
        </section>

        <aside className="space-y-6">
          <div>
            <h3 className="type-heading text-[15px]">Object</h3>
            <dl className="mt-1 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              <Row label="Key" mono>
                <button
                  type="button"
                  onClick={() => copy(metadata.key, 'Copied key')}
                  className="text-left hover:underline hover:decoration-[var(--signal)] hover:decoration-2"
                  title="Copy key"
                >
                  {metadata.key}
                </button>
              </Row>
              <Row label="Size">
                <span className="tabular">{formatBytes(metadata.size)}</span>{' '}
                <span className="tabular text-[var(--muted-foreground)]">({metadata.size.toLocaleString()} bytes)</span>
              </Row>
              <Row label="Last modified">{formatDate(metadata.lastModified)}</Row>
              <Row label="ETag" mono>
                <button type="button" onClick={() => copy(metadata.etag, 'Copied ETag')} className="text-left hover:underline" title="Copy ETag">
                  {metadata.etag}
                </button>
              </Row>
              <Row label="Storage class">{metadata.storageClass || 'Standard'}</Row>
              {metadata.versionId && <Row label="Version ID" mono>{metadata.versionId}</Row>}
            </dl>
          </div>

          <div>
            <div className="flex items-baseline justify-between">
              <h3 className="type-heading text-[15px]">Headers</h3>
              {canWrite && (
                <Button variant="link" size="sm" onClick={() => setMetaOpen(true)}>
                  Edit
                </Button>
              )}
            </div>
            <dl className="mt-1 divide-y divide-[var(--border)] border-y border-[var(--border)]">
              <Row label="Content-Type" mono>{metadata.contentType || 'application/octet-stream'}</Row>
              <Row label="Cache-Control" mono>{metadata.cacheControl || <span className="font-sans text-[var(--muted-foreground)]">Not set</span>}</Row>
              <Row label="Disposition" mono>{metadata.contentDisposition || <span className="font-sans text-[var(--muted-foreground)]">Not set</span>}</Row>
              {metadata.contentEncoding && <Row label="Encoding" mono>{metadata.contentEncoding}</Row>}
              {metadata.contentLanguage && <Row label="Language" mono>{metadata.contentLanguage}</Row>}
            </dl>
          </div>

          <div>
            <h3 className="type-heading text-[15px]">Custom metadata</h3>
            {userMeta.length > 0 ? (
              <dl className="mt-1 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {userMeta.map(([key, value]) => (
                  <Row key={key} label={key} mono>
                    {value}
                  </Row>
                ))}
              </dl>
            ) : (
              <p className="mt-1 text-[13px] text-[var(--muted-foreground)]">
                None. Custom metadata is returned as <span className="font-mono">x-amz-meta-*</span> headers.
              </p>
            )}
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete ${fileName}?`}
        description="The object is removed for good: Garage keeps no previous versions. Anything that links to it will get a 404."
        confirmLabel="Delete object"
        loading={deleting}
        onConfirm={handleDelete}
      />
      {bucketName && (
        <>
          <CopyMoveDialog
            open={copyMode !== null}
            onOpenChange={(o) => !o && setCopyMode(null)}
            bucketName={bucketName}
            sourceKey={metadata.key}
            mode={copyMode ?? 'copy'}
            onDone={(dest) => {
              if (copyMode === 'move') navigate(`/buckets/${dest.bucket}/objects/${encodeURIComponent(dest.key)}`, { replace: true });
            }}
          />
          <LinkDialog open={shareOpen} onOpenChange={setShareOpen} bucketName={bucketName} kind="download" objectKey={metadata.key} />
          <MetadataDialog
            open={metaOpen}
            onOpenChange={(o) => {
              setMetaOpen(o);
              if (!o) setReload((n) => n + 1);
            }}
            bucketName={bucketName}
            metadata={metadata}
          />
        </>
      )}
    </div>
  );
}
