import { useState } from 'react';
import { useParams } from 'react-router';
import { useAccessKeys, useGrantBucketPermission } from '@/hooks/useApi';
import type { AccessKey } from '@/types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectOption } from '@/components/ui/select';
import { Field, PageBody, Section } from '@/components/ui/section';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

// Stable fallback so derived lists don't change identity while keys load.
const NO_KEYS: AccessKey[] = [];

type Perms = { read: boolean; write: boolean; owner: boolean };
const FLAGS: { flag: keyof Perms; label: string; description: string }[] = [
  { flag: 'read', label: 'Read', description: 'List and download objects.' },
  { flag: 'write', label: 'Write', description: 'Upload, overwrite and delete objects.' },
  {
    flag: 'owner',
    label: 'Owner',
    description: 'Change bucket settings such as lifecycle, CORS and website hosting. Does not include read or write.',
  },
];

export function BucketPermissions() {
  const { bucketName = '' } = useParams<{ bucketName: string }>();
  const { data: keys = NO_KEYS, isLoading } = useAccessKeys();
  const grant = useGrantBucketPermission();

  const permsOf = (k: AccessKey) => k.permissions.find((p) => p.bucketName === bucketName || p.bucketId === bucketName);
  const granted = keys.filter((k) => {
    const p = permsOf(k);
    return p && (p.read || p.write || p.owner);
  });
  const others = keys.filter((k) => !granted.includes(k));

  const [newKey, setNewKey] = useState('');
  const [newPerms, setNewPerms] = useState<Perms>({ read: true, write: false, owner: false });
  const [revoking, setRevoking] = useState<AccessKey | null>(null);

  const save = (accessKeyId: string, permissions: Perms) =>
    grant.mutateAsync({ bucketName, accessKeyId, permissions }).catch(() => {
      /* the axios interceptor shows the error */
    });

  const toggle = (k: AccessKey, flag: keyof Perms) => {
    const p = permsOf(k)!;
    const next = { read: p.read, write: p.write, owner: p.owner, [flag]: !p[flag] };
    if (!next.read && !next.write && !next.owner) {
      setRevoking(k);
      return;
    }
    void save(k.accessKeyId, next);
  };

  const onGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey || !(newPerms.read || newPerms.write || newPerms.owner)) return;
    await save(newKey, newPerms);
    setNewKey('');
    setNewPerms({ read: true, write: false, owner: false });
  };

  return (
    <PageBody>
      <Section
        title="Keys with access"
        description="Changes apply immediately. Clearing every box revokes the key's access to this bucket."
      >
        {isLoading ? (
          <p className="text-[13.5px] text-[var(--muted-foreground)]">Loading keys…</p>
        ) : granted.length === 0 ? (
          <p className="text-[13.5px] text-[var(--muted-foreground)]">
            No key can use this bucket yet. Grant one below so applications can reach it over S3.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--card)]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  {FLAGS.map((f) => (
                    <TableHead key={f.flag} className="w-20 text-center" title={f.description}>
                      {f.label}
                    </TableHead>
                  ))}
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {granted.map((k) => {
                  const p = permsOf(k)!;
                  return (
                    <TableRow key={k.accessKeyId}>
                      <TableCell>
                        <div className="font-medium">{k.name || 'unnamed'}</div>
                        <div className="font-mono text-[12px] text-[var(--muted-foreground)]">{k.accessKeyId}</div>
                      </TableCell>
                      {FLAGS.map((f) => (
                        <TableCell key={f.flag} className="text-center">
                          <span className="inline-flex justify-center">
                            <Checkbox
                              checked={p[f.flag]}
                              disabled={grant.isPending}
                              onCheckedChange={() => toggle(k, f.flag)}
                              aria-label={`${f.label} for ${k.name || k.accessKeyId}`}
                            />
                          </span>
                        </TableCell>
                      ))}
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => setRevoking(k)}>
                          Revoke
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      <Section title="Grant access" description="Give another access key permissions on this bucket.">
        {others.length === 0 ? (
          <p className="text-[13.5px] text-[var(--muted-foreground)]">
            {keys.length === 0 ? 'There are no access keys yet. Create one on the Access keys page.' : 'Every access key already has access.'}
          </p>
        ) : (
          <form onSubmit={onGrant} className="max-w-xl space-y-5">
            <Field label="Access key">
              <Select value={newKey} onChange={setNewKey} placeholder="Choose a key">
                {others.map((k) => (
                  <SelectOption key={k.accessKeyId} value={k.accessKeyId}>
                    {k.name || k.accessKeyId}
                  </SelectOption>
                ))}
              </Select>
            </Field>
            <fieldset className="space-y-3">
              <legend className="mb-2 text-[13.5px] font-medium">Permissions</legend>
              {FLAGS.map((f) => (
                <label key={f.flag} className="flex cursor-pointer items-start gap-3">
                  <Checkbox
                    checked={newPerms[f.flag]}
                    onCheckedChange={(v) => setNewPerms((p) => ({ ...p, [f.flag]: v }))}
                  />
                  <span>
                    <span className="block text-[13.5px] font-medium leading-tight">{f.label}</span>
                    <span className="block text-[12.5px] text-[var(--muted-foreground)]">{f.description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <Button type="submit" disabled={!newKey || !(newPerms.read || newPerms.write || newPerms.owner) || grant.isPending}>
              {grant.isPending ? 'Granting…' : 'Grant access'}
            </Button>
          </form>
        )}
      </Section>

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={`Revoke ${revoking?.name || 'this key'}'s access?`}
        description="Applications using this key will immediately get Access Denied on this bucket. The key itself is kept."
        confirmLabel="Revoke access"
        loading={grant.isPending}
        onConfirm={async () => {
          if (revoking) await save(revoking.accessKeyId, { read: false, write: false, owner: false });
          setRevoking(null);
        }}
      />
    </PageBody>
  );
}
