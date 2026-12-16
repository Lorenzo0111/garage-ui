import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Notice } from '@/components/ui/section';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiError, bucketConfigApi } from '@/lib/api';
import type { ObjectMetadata } from '@/types';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bucketName: string;
  metadata: ObjectMetadata;
}

const META_KEY = /^[a-z0-9-_]+$/i;

export function MetadataDialog(props: Props) {
  return props.open ? <MetadataForm key={props.metadata.etag} {...props} /> : null;
}

function MetadataForm({ open, onOpenChange, bucketName, metadata }: Props) {
  const queryClient = useQueryClient();
  const [headers, setHeaders] = useState({
    contentType: metadata.contentType ?? '',
    cacheControl: metadata.cacheControl ?? '',
    contentDisposition: metadata.contentDisposition ?? '',
    contentEncoding: metadata.contentEncoding ?? '',
    contentLanguage: metadata.contentLanguage ?? '',
  });
  const [userMeta, setUserMeta] = useState<{ k: string; v: string }[]>(
    Object.entries(metadata.metadata ?? {}).map(([k, v]) => ({ k, v })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (field: keyof typeof headers) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setHeaders((h) => ({ ...h, [field]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const entries = userMeta.filter((m) => m.k.trim() || m.v.trim());
    const bad = entries.find((m) => !META_KEY.test(m.k.trim()));
    if (bad) return setError(`"${bad.k}" is not a valid metadata name. Use letters, digits, hyphens and underscores.`);
    const names = entries.map((m) => m.k.trim().toLowerCase());
    if (new Set(names).size !== names.length) return setError('Each metadata name can only be used once.');
    setBusy(true);
    try {
      await bucketConfigApi.updateMetadata(bucketName, metadata.key, {
        contentType: headers.contentType.trim() || 'application/octet-stream',
        cacheControl: headers.cacheControl.trim() || undefined,
        contentDisposition: headers.contentDisposition.trim() || undefined,
        contentEncoding: headers.contentEncoding.trim() || undefined,
        contentLanguage: headers.contentLanguage.trim() || undefined,
        userMetadata: Object.fromEntries(entries.map((m) => [m.k.trim().toLowerCase(), m.v])),
      });
      toast.success('Saved headers and metadata');
      queryClient.invalidateQueries({ queryKey: ['objects'] });
      onOpenChange(false);
    } catch (err) {
      setError(apiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)} size="wide">
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <div>
              <DialogTitle>Edit headers and metadata</DialogTitle>
              <DialogDescription className="break-all">
                Sent back with every download of <span className="font-mono text-[12.5px] text-[var(--foreground)]">{metadata.key}</span>.
              </DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Content type" htmlFor="m-ct">
                <Input id="m-ct" value={headers.contentType} onChange={set('contentType')} placeholder="image/png" className="font-mono text-[13px]" />
              </Field>
              <Field label="Cache control" htmlFor="m-cc">
                <Input id="m-cc" value={headers.cacheControl} onChange={set('cacheControl')} placeholder="public, max-age=86400" className="font-mono text-[13px]" />
              </Field>
              <Field label="Content disposition" htmlFor="m-cd" hint='Use attachment; filename="name.ext" to force a download.'>
                <Input id="m-cd" value={headers.contentDisposition} onChange={set('contentDisposition')} placeholder="inline" className="font-mono text-[13px]" />
              </Field>
              <Field label="Content encoding" htmlFor="m-ce">
                <Input id="m-ce" value={headers.contentEncoding} onChange={set('contentEncoding')} placeholder="gzip" className="font-mono text-[13px]" />
              </Field>
              <Field label="Content language" htmlFor="m-cl">
                <Input id="m-cl" value={headers.contentLanguage} onChange={set('contentLanguage')} placeholder="en" className="font-mono text-[13px]" />
              </Field>
            </div>

            <div>
              <h3 className="text-[13.5px] font-medium">Custom metadata</h3>
              <p className="mt-0.5 text-[12.5px] text-[var(--muted-foreground)]">
                Returned as <span className="font-mono">x-amz-meta-</span> headers.
              </p>
              <div className="mt-2 space-y-2">
                {userMeta.map((m, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      aria-label={`Metadata name ${i + 1}`}
                      value={m.k}
                      onChange={(e) => setUserMeta((rows) => rows.map((r, j) => (j === i ? { ...r, k: e.target.value } : r)))}
                      placeholder="name"
                      className="w-2/5 font-mono text-[13px]"
                    />
                    <Input
                      aria-label={`Metadata value ${i + 1}`}
                      value={m.v}
                      onChange={(e) => setUserMeta((rows) => rows.map((r, j) => (j === i ? { ...r, v: e.target.value } : r)))}
                      placeholder="value"
                      className="flex-1 font-mono text-[13px]"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove metadata ${m.k || i + 1}`}
                      onClick={() => setUserMeta((rows) => rows.filter((_, j) => j !== i))}
                    >
                      <X />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="secondary" size="sm" onClick={() => setUserMeta((rows) => [...rows, { k: '', v: '' }])}>
                  <Plus /> Add metadata
                </Button>
              </div>
            </div>

            <Notice tone="info">
              S3 cannot change headers in place, so Garage rewrites the object onto itself. Its last-modified date changes; the data does not.
            </Notice>
            {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
