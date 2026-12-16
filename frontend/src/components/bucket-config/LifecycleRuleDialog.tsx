import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectOption } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Field } from '@/components/ui/section';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { QUOTA_UNIT_BYTES, bytesToQuotaValue, type QuotaUnit } from '@/lib/quota-utils';
import { cn } from '@/lib/utils';
import type { LifecycleRule } from '@/types';

type ExpireMode = 'none' | 'days' | 'date';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: LifecycleRule;
  existingIds: string[];
  onSubmit: (rule: LifecycleRule) => Promise<void>;
}

const presets: { label: string; rule: Partial<LifecycleRule> }[] = [
  { label: 'Keep backups for 30 days', rule: { id: 'expire-backups', prefix: 'backups/', expirationDays: 30 } },
  { label: 'Delete temporary files after a day', rule: { id: 'expire-tmp', prefix: 'tmp/', expirationDays: 1 } },
  { label: 'Clean up stalled uploads', rule: { id: 'abort-incomplete-uploads', abortIncompleteUploadsAfterDays: 7 } },
];

function sizeParts(bytes?: number): { value: string; unit: QuotaUnit } {
  if (!bytes) return { value: '', unit: 'MB' };
  const { value, unit } = bytesToQuotaValue(bytes);
  return { value: String(value), unit };
}

export function LifecycleRuleDialog({ open, onOpenChange, initial, existingIds, onSubmit }: Props) {
  const isNew = !initial;
  const [id, setId] = useState(initial?.id ?? '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [prefix, setPrefix] = useState(initial?.prefix ?? '');
  const [minSize, setMinSize] = useState(sizeParts(initial?.objectSizeGreaterThan));
  const [maxSize, setMaxSize] = useState(sizeParts(initial?.objectSizeLessThan));
  const [mode, setMode] = useState<ExpireMode>(initial?.expirationDays ? 'days' : initial?.expirationDate ? 'date' : isNew ? 'days' : 'none');
  const [days, setDays] = useState(String(initial?.expirationDays ?? 30));
  const [date, setDate] = useState(initial?.expirationDate?.slice(0, 10) ?? '');
  const [abortOn, setAbortOn] = useState(!!initial?.abortIncompleteUploadsAfterDays);
  const [abortDays, setAbortDays] = useState(String(initial?.abortIncompleteUploadsAfterDays ?? 7));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (p: Partial<LifecycleRule>) => {
    let base = p.id ?? 'rule';
    let n = 2;
    while (existingIds.includes(base)) base = `${p.id}-${n++}`;
    setId(base);
    setPrefix(p.prefix ?? '');
    setMode(p.expirationDays ? 'days' : 'none');
    if (p.expirationDays) setDays(String(p.expirationDays));
    setAbortOn(!!p.abortIncompleteUploadsAfterDays);
    if (p.abortIncompleteUploadsAfterDays) setAbortDays(String(p.abortIncompleteUploadsAfterDays));
  };

  const toBytes = (p: { value: string; unit: QuotaUnit }) => (p.value ? Math.round(Number(p.value) * QUOTA_UNIT_BYTES[p.unit]) : undefined);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = id.trim();
    if (!trimmed) return setError('Give the rule a name, so you can recognise it later.');
    if (existingIds.includes(trimmed)) return setError(`Another rule is already called ${trimmed}.`);
    const rule: LifecycleRule = { id: trimmed, enabled };
    if (prefix.trim()) rule.prefix = prefix.trim();
    const gt = toBytes(minSize);
    const lt = toBytes(maxSize);
    if ((gt != null && !(gt > 0)) || (lt != null && !(lt > 0))) return setError('Object sizes must be positive numbers.');
    if (gt && lt && gt >= lt) return setError('The minimum size must be smaller than the maximum size.');
    if (gt) rule.objectSizeGreaterThan = gt;
    if (lt) rule.objectSizeLessThan = lt;
    if (mode === 'days') {
      const d = Number(days);
      if (!Number.isInteger(d) || d < 1) return setError('Expiration needs a whole number of days, 1 or more.');
      rule.expirationDays = d;
    } else if (mode === 'date') {
      if (!date) return setError('Pick the date objects should be deleted on.');
      rule.expirationDate = `${date}T00:00:00Z`;
    }
    if (abortOn) {
      const d = Number(abortDays);
      if (!Number.isInteger(d) || d < 1) return setError('Upload cleanup needs a whole number of days, 1 or more.');
      rule.abortIncompleteUploadsAfterDays = d;
    }
    if (!rule.expirationDays && !rule.expirationDate && !rule.abortIncompleteUploadsAfterDays) {
      return setError('Choose at least one action: delete objects, or clean up unfinished uploads.');
    }
    setSubmitting(true);
    try {
      await onSubmit(rule);
    } catch {
      // The API interceptor already reported the error.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="form">
      <DialogContent>
        <form onSubmit={submit} noValidate>
          <DialogHeader>
            <div>
              <DialogTitle>{isNew ? 'Add lifecycle rule' : `Edit rule ${initial?.id}`}</DialogTitle>
              <DialogDescription>Choose which objects the rule applies to, then what happens to them.</DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-6">
            {isNew && (
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyPreset(p.rule)}
                    className="rounded-[3px] border border-[var(--input)] px-2 py-1 text-[12.5px] hover:border-[var(--foreground)]"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="Rule name" htmlFor="lc-id">
                <Input id="lc-id" value={id} onChange={(e) => setId(e.target.value)} placeholder="expire-old-logs" className="font-mono text-[13px]" />
              </Field>
              <label className="flex h-9 items-center gap-2 text-[13.5px]">
                <Switch checked={enabled} onCheckedChange={setEnabled} /> Active
              </label>
            </div>

            <fieldset className="space-y-4">
              <legend className="type-heading mb-3 text-[14px]">Objects</legend>
              <Field label="Key prefix" htmlFor="lc-prefix" hint="Leave empty to include every object in the bucket.">
                <Input id="lc-prefix" value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="logs/" className="font-mono text-[13px]" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <SizeField label="Larger than" value={minSize} onChange={setMinSize} id="lc-min" />
                <SizeField label="Smaller than" value={maxSize} onChange={setMaxSize} id="lc-max" />
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="type-heading mb-3 text-[14px]">Actions</legend>
              <div role="radiogroup" aria-label="Delete objects" className="grid gap-1.5 sm:grid-cols-3">
                {(
                  [
                    ['days', 'After a number of days'],
                    ['date', 'On a date'],
                    ['none', "Don't delete objects"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={mode === value}
                    onClick={() => setMode(value)}
                    className={cn(
                      'rounded-[4px] border px-3 py-2 text-left text-[13px] transition-colors',
                      mode === value
                        ? 'border-[var(--foreground)] bg-[var(--signal-soft)] font-medium'
                        : 'border-[var(--input)] hover:border-[var(--foreground)]',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {mode === 'days' && (
                <Field label="Delete objects this many days after they were uploaded" htmlFor="lc-days">
                  <Input id="lc-days" type="number" min={1} step={1} value={days} onChange={(e) => setDays(e.target.value)} className="w-32" />
                </Field>
              )}
              {mode === 'date' && (
                <Field label="Delete matching objects on" htmlFor="lc-date" hint="Objects are deleted at midnight UTC on that day, and any object matching later is deleted too.">
                  <Input id="lc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-48" />
                </Field>
              )}

              <div className="rounded-[4px] border border-[var(--border)] px-3 py-3">
                <label className="flex items-center gap-2 text-[13.5px] font-medium">
                  <Switch checked={abortOn} onCheckedChange={setAbortOn} />
                  Abort uploads that were never finished
                </label>
                {abortOn && (
                  <div className="mt-3 flex items-center gap-2 text-[13px]">
                    <span>after</span>
                    <Input type="number" min={1} step={1} value={abortDays} onChange={(e) => setAbortDays(e.target.value)} className="w-24" aria-label="Days before aborting" />
                    <span>days</span>
                  </div>
                )}
                <p className="mt-2 text-[12.5px] text-[var(--muted-foreground)]">
                  Interrupted multipart uploads keep their parts on disk until they are aborted.
                </p>
              </div>
            </fieldset>

            {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {isNew ? 'Add rule' : 'Save rule'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SizeField({
  label,
  id,
  value,
  onChange,
}: {
  label: string;
  id: string;
  value: { value: string; unit: QuotaUnit };
  onChange: (v: { value: string; unit: QuotaUnit }) => void;
}) {
  return (
    <Field label={label} htmlFor={id} hint="Optional">
      <div className="flex gap-2">
        <Input id={id} type="number" min={0} value={value.value} onChange={(e) => onChange({ ...value, value: e.target.value })} className="min-w-0 flex-1" />
        <Select value={value.unit} onChange={(u) => onChange({ ...value, unit: u as QuotaUnit })} className="w-20">
          {(Object.keys(QUOTA_UNIT_BYTES) as QuotaUnit[]).map((u) => (
            <SelectOption key={u} value={u}>
              {u}
            </SelectOption>
          ))}
        </Select>
      </div>
    </Field>
  );
}
