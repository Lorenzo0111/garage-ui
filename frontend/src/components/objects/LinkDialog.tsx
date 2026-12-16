import { useState } from 'react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Field, Textarea } from '@/components/ui/section';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiError, bucketConfigApi, objectsApi } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { LINK_LIFETIMES } from '@/lib/object-keys';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bucketName: string;
  /** "download" shares an existing object; "upload" lets someone without an account put one file. */
  kind: 'download' | 'upload';
  /** Object key for downloads, or the folder to suggest for uploads. */
  objectKey: string;
}

export function LinkDialog(props: Props) {
  return props.open ? <LinkForm key={props.kind + props.objectKey} {...props} /> : null;
}

function LinkForm({ open, onOpenChange, bucketName, kind, objectKey }: Props) {
  const [lifetime, setLifetime] = useState('86400');
  const [uploadKey, setUploadKey] = useState(objectKey);
  const [link, setLink] = useState<{ url: string; expiresAt: Date } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const secs = Number(lifetime);
    try {
      setBusy(true);
      if (kind === 'download') {
        const url = await objectsApi.getPresignedUrl(bucketName, objectKey, secs);
        setLink({ url, expiresAt: new Date(Date.now() + secs * 1000) });
      } else {
        const key = uploadKey.trim().replace(/^\/+/, '');
        if (!key || key.endsWith('/')) {
          setError('Enter the full key the uploaded file will be saved as, including its name.');
          return;
        }
        const res = await bucketConfigApi.presignUpload(bucketName, key, secs);
        setLink({ url: res.url, expiresAt: new Date(res.expiresAt) });
      }
    } catch (err) {
      setError(apiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string, what: string) => {
    if (await copyText(text)) toast.success(`Copied ${what}`);
    else toast.error('The clipboard is not available in this browser.');
  };

  const curl = link && kind === 'upload' ? `curl -X PUT --upload-file ./your-file '${link.url}'` : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="form">
      <DialogContent>
        <form onSubmit={create} noValidate>
          <DialogHeader>
            <div>
              <DialogTitle>{kind === 'download' ? 'Share a download link' : 'Create an upload link'}</DialogTitle>
              <DialogDescription className="break-all">
                {kind === 'download' ? (
                  <>
                    Anyone with the link can download <span className="font-mono text-[12.5px] text-[var(--foreground)]">{objectKey}</span> until it expires. No account needed.
                  </>
                ) : (
                  'Anyone with the link can upload one file to the key you choose, until it expires. No account needed.'
                )}
              </DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {kind === 'upload' && (
              <Field label="Save the file as" htmlFor="upload-key" hint="An upload to this key replaces any object already there.">
                <Input
                  id="upload-key"
                  value={uploadKey}
                  onChange={(e) => {
                    setUploadKey(e.target.value);
                    setLink(null);
                  }}
                  placeholder="incoming/report.pdf"
                  className="font-mono text-[13px]"
                  autoFocus
                />
              </Field>
            )}
            <Field label="Link stops working after">
              <Select
                value={lifetime}
                onChange={(v) => {
                  setLifetime(v);
                  setLink(null);
                }}
              >
                {LINK_LIFETIMES.map((l) => (
                  <SelectOption key={l.seconds} value={String(l.seconds)}>
                    {l.label}
                  </SelectOption>
                ))}
              </Select>
            </Field>

            {link && (
              <div className="space-y-3">
                <Field label="Link" hint={`Expires ${link.expiresAt.toLocaleString()}.`}>
                  <div className="flex gap-2">
                    <Input readOnly value={link.url} className="font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} aria-label="Link" />
                    <Button type="button" variant="secondary" onClick={() => copy(link.url, 'link')}>
                      <Copy /> Copy
                    </Button>
                  </div>
                </Field>
                {kind === 'upload' && (
                  <Field label="Upload from a terminal">
                    <div className="flex items-start gap-2">
                      <Textarea readOnly value={curl} rows={3} className="font-mono text-[12px]" aria-label="curl command" />
                      <Button type="button" variant="secondary" onClick={() => copy(curl, 'command')} aria-label="Copy command">
                        <Copy />
                      </Button>
                    </div>
                  </Field>
                )}
              </div>
            )}
            {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {link ? 'Done' : 'Cancel'}
            </Button>
            {!link && (
              <Button type="submit" disabled={busy}>
                {busy ? 'Creating link…' : 'Create link'}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
