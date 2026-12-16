import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { bucketConfigApi } from '@/lib/api';
import { queryKeys } from '@/lib/query-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Field } from '@/components/ui/section';
import type { GarageBucketDetails } from '@/types';

// Garage applies S3 bucket naming rules to global aliases.
const ALIAS_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

interface Props {
  bucketName: string;
  details: GarageBucketDetails;
  canAdd: boolean;
  canRemove: boolean;
}

type AliasBody = { globalAlias?: string; localAlias?: string; accessKeyId?: string };

export function BucketAliases({ bucketName, details, canAdd, canRemove }: Props) {
  const queryClient = useQueryClient();
  const [globalAlias, setGlobalAlias] = useState('');
  const [localAlias, setLocalAlias] = useState('');
  const [localKey, setLocalKey] = useState(details.keys[0]?.accessKeyId ?? '');
  const [error, setError] = useState<string | null>(null);

  const done = (updated: GarageBucketDetails) => {
    queryClient.setQueryData(queryKeys.buckets.detail(bucketName), updated);
    queryClient.invalidateQueries({ queryKey: queryKeys.buckets.list() });
  };
  const add = useMutation({ mutationFn: (b: AliasBody) => bucketConfigApi.addAlias(bucketName, b), onSuccess: done });
  const remove = useMutation({ mutationFn: (b: AliasBody) => bucketConfigApi.removeAlias(bucketName, b), onSuccess: done });

  const addGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const v = globalAlias.trim();
    if (!ALIAS_RE.test(v)) return setError('Use 3 to 63 lowercase letters, digits, dots or hyphens, starting and ending with a letter or digit.');
    await add.mutateAsync({ globalAlias: v }).then(() => {
      toast.success(`${v} now points to this bucket`);
      setGlobalAlias('');
    }).catch(() => {});
  };
  const addLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const v = localAlias.trim();
    if (!ALIAS_RE.test(v)) return setError('Use 3 to 63 lowercase letters, digits, dots or hyphens.');
    if (!localKey) return setError('Choose the key the name belongs to.');
    await add.mutateAsync({ localAlias: v, accessKeyId: localKey }).then(() => {
      toast.success(`Added ${v} for that key`);
      setLocalAlias('');
    }).catch(() => {});
  };

  const locals = details.keys.flatMap((k) => k.bucketLocalAliases.map((alias) => ({ alias, key: k })));
  const isCurrent = (a: string) => a === bucketName;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-[13.5px] font-medium">Global names</h3>
        <p className="mt-0.5 text-[12.5px] text-[var(--muted-foreground)]">Every access key can reach the bucket under these names.</p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {details.globalAliases.map((a) => (
            <li key={a} className="inline-flex h-7 items-center gap-1 rounded-[4px] border border-[var(--input)] bg-[var(--card)] pl-2 pr-1 font-mono text-[12.5px]">
              {a}
              {isCurrent(a) && <span className="ml-1 font-sans text-[11.5px] text-[var(--muted-foreground)]">this page</span>}
              {canRemove && details.globalAliases.length > 1 && !isCurrent(a) && (
                <button
                  type="button"
                  aria-label={`Remove name ${a}`}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-[3px] text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
                  onClick={() => remove.mutateAsync({ globalAlias: a }).then(() => toast.success(`Removed ${a}`)).catch(() => {})}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
        {canAdd && (
          <form onSubmit={addGlobal} className="mt-3 flex max-w-md gap-2">
            <Input value={globalAlias} onChange={(e) => setGlobalAlias(e.target.value)} placeholder="cdn.example.com" aria-label="New global name" className="font-mono text-[13px]" />
            <Button type="submit" variant="secondary" disabled={!globalAlias.trim() || add.isPending}>
              <Plus /> Add
            </Button>
          </form>
        )}
        <p className="mt-2 text-[12.5px] text-[var(--muted-foreground)]">
          For website hosting, a global name equal to the domain serves the site on that domain.
        </p>
      </div>

      <div>
        <h3 className="text-[13.5px] font-medium">Names private to one key</h3>
        <p className="mt-0.5 text-[12.5px] text-[var(--muted-foreground)]">
          A local name only exists for the key that owns it, so two keys can each have their own bucket called <span className="font-mono">backups</span>.
        </p>
        {locals.length > 0 ? (
          <ul className="mt-2 divide-y divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--card)]">
            {locals.map(({ alias, key }) => (
              <li key={key.accessKeyId + alias} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                <span className="min-w-0 truncate">
                  <span className="font-mono">{alias}</span>
                  <span className="text-[var(--muted-foreground)]"> for {key.name || key.accessKeyId}</span>
                </span>
                {canRemove && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => remove.mutateAsync({ localAlias: alias, accessKeyId: key.accessKeyId }).then(() => toast.success(`Removed ${alias}`)).catch(() => {})}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[13px] text-[var(--muted-foreground)]">None.</p>
        )}
        {canAdd && details.keys.length > 0 && (
          <form onSubmit={addLocal} className="mt-3 grid max-w-xl gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Name" htmlFor="local-alias">
              <Input id="local-alias" value={localAlias} onChange={(e) => setLocalAlias(e.target.value)} placeholder="backups" className="font-mono text-[13px]" />
            </Field>
            <Field label="For key">
              <Select value={localKey} onChange={setLocalKey}>
                {details.keys.map((k) => (
                  <SelectOption key={k.accessKeyId} value={k.accessKeyId}>
                    {k.name || k.accessKeyId}
                  </SelectOption>
                ))}
              </Select>
            </Field>
            <Button type="submit" variant="secondary" disabled={!localAlias.trim() || add.isPending}>
              <Plus /> Add
            </Button>
          </form>
        )}
        {canAdd && details.keys.length === 0 && (
          <p className="mt-2 text-[12.5px] text-[var(--muted-foreground)]">Attach a key on the Permissions tab to give it a private name for this bucket.</p>
        )}
      </div>
      {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
    </div>
  );
}
