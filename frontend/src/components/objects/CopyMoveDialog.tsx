import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectOption } from '@/components/ui/select';
import { Field, Notice } from '@/components/ui/section';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { apiError, bucketConfigApi } from '@/lib/api';
import { useBuckets } from '@/hooks/useApi';
import { useBucketCan } from '@/hooks/usePermissions';
import { suggestCopyKey } from '@/lib/object-keys';

export type CopyMode = 'copy' | 'move';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bucketName: string;
  sourceKey: string;
  mode: CopyMode;
  onDone?: (destination: { bucket: string; key: string }) => void;
}

/** Copy, move or rename an object or a whole folder, inside this bucket or into another one. */
export function CopyMoveDialog(props: Props) {
  // Remount per source so the form always starts from the clicked object.
  return props.open ? <CopyMoveForm key={`${props.mode}:${props.sourceKey}`} {...props} /> : null;
}

function CopyMoveForm({ open, onOpenChange, bucketName, sourceKey, mode, onDone }: Props) {
  const queryClient = useQueryClient();
  const { data: buckets = [] } = useBuckets();
  const canBucket = useBucketCan();
  const isFolder = sourceKey.endsWith('/');
  const targets = buckets.filter((b) => canBucket(b, 'object.write'));

  const [destBucket, setDestBucket] = useState(bucketName);
  const [destKey, setDestKey] = useState(mode === 'copy' ? suggestCopyKey(sourceKey) : sourceKey);
  const [overwrite, setOverwrite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const noun = isFolder ? 'folder' : 'object';
  const verb = mode === 'copy' ? 'Copy' : 'Move';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    let key = destKey.trim().replace(/^\/+/, '');
    if (!key) return setError(`Enter where the ${noun} should go.`);
    if (isFolder && !key.endsWith('/')) key += '/';
    if (!isFolder && key.endsWith('/')) key += sourceKey.split('/').pop();
    if (destBucket === bucketName && key === sourceKey) return setError('The destination is the same as the source.');
    if (isFolder && destBucket === bucketName && key.startsWith(sourceKey))
      return setError('A folder cannot be placed inside itself.');

    setBusy(true);
    try {
      const res = await bucketConfigApi.copyObject(bucketName, {
        sourceKey,
        destinationBucket: destBucket === bucketName ? undefined : destBucket,
        destinationKey: key,
        move: mode === 'move',
        overwrite,
      });
      const failed = res.failed?.length ?? 0;
      const done = `${mode === 'copy' ? 'Copied' : 'Moved'} ${res.copied} object${res.copied === 1 ? '' : 's'}`;
      if (failed > 0) toast.warning(`${done}. ${failed} could not be ${mode === 'copy' ? 'copied' : 'moved'}: ${res.failed!.slice(0, 3).join(', ')}`);
      else toast.success(done);
      queryClient.invalidateQueries({ queryKey: ['objects'] });
      queryClient.invalidateQueries({ queryKey: ['buckets'] });
      onOpenChange(false);
      onDone?.({ bucket: destBucket, key });
    } catch (err) {
      const { code, message } = apiError(err);
      setError(
        code === 'CONFLICT' || /exist/i.test(message)
          ? 'Something already exists at the destination. Tick "Replace existing objects" to overwrite it.'
          : message,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)} size="form">
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <div>
              <DialogTitle>
                {verb} {noun}
              </DialogTitle>
              <DialogDescription className="break-all">
                From <span className="font-mono text-[12.5px] text-[var(--foreground)]">{bucketName}/{sourceKey}</span>
              </DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {targets.length > 1 && (
              <Field label="Destination bucket">
                <Select value={destBucket} onChange={setDestBucket}>
                  {targets.map((b) => (
                    <SelectOption key={b.name} value={b.name}>
                      {b.name}
                    </SelectOption>
                  ))}
                </Select>
              </Field>
            )}
            <Field
              label={isFolder ? 'Destination folder' : 'Destination key'}
              htmlFor="copy-dest"
              hint={
                isFolder
                  ? 'Every object under the folder keeps its path relative to it.'
                  : mode === 'move'
                    ? 'Change only the last part to rename the object in place.'
                    : 'End with / to keep the current file name.'
              }
            >
              <Input id="copy-dest" value={destKey} onChange={(e) => setDestKey(e.target.value)} className="font-mono text-[13px]" autoFocus />
            </Field>
            <label className="flex items-center gap-2 text-[13.5px]">
              <Checkbox checked={overwrite} onCheckedChange={setOverwrite} />
              Replace existing objects at the destination
            </label>
            {mode === 'move' && (
              <Notice tone="info">
                S3 has no rename, so the console copies each object and then deletes the original.
                {isFolder ? ' Large folders take a while, up to 10,000 objects per move.' : ''}
              </Notice>
            )}
            {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? `${mode === 'copy' ? 'Copying' : 'Moving'}…` : `${verb} ${noun}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
