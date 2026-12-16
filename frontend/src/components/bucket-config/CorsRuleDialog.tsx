import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, Textarea } from '@/components/ui/section';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { parseList } from '@/lib/s3-config';
import { cn } from '@/lib/utils';
import type { CorsRule } from '@/types';

const METHODS = ['GET', 'HEAD', 'PUT', 'POST', 'DELETE'] as const;

const presets: { label: string; rule: CorsRule }[] = [
  {
    label: 'Public reads from any site',
    rule: { allowedOrigins: ['*'], allowedMethods: ['GET', 'HEAD'], allowedHeaders: [], exposeHeaders: ['ETag'], maxAgeSeconds: 3600 },
  },
  {
    label: 'Browser uploads from my app',
    rule: {
      allowedOrigins: ['https://app.example.com'],
      allowedMethods: ['GET', 'PUT', 'POST', 'HEAD'],
      allowedHeaders: ['*'],
      exposeHeaders: ['ETag'],
      maxAgeSeconds: 600,
    },
  },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: CorsRule;
  onSubmit: (rule: CorsRule) => Promise<void>;
}

export function CorsRuleDialog({ open, onOpenChange, initial, onSubmit }: Props) {
  const [origins, setOrigins] = useState((initial?.allowedOrigins ?? []).join('\n'));
  const [methods, setMethods] = useState<string[]>(initial?.allowedMethods ?? ['GET', 'HEAD']);
  const [headers, setHeaders] = useState((initial?.allowedHeaders ?? []).join('\n'));
  const [expose, setExpose] = useState((initial?.exposeHeaders ?? []).join('\n'));
  const [maxAge, setMaxAge] = useState(initial?.maxAgeSeconds ? String(initial.maxAgeSeconds) : '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const applyPreset = (r: CorsRule) => {
    setOrigins(r.allowedOrigins.join('\n'));
    setMethods(r.allowedMethods);
    setHeaders((r.allowedHeaders ?? []).join('\n'));
    setExpose((r.exposeHeaders ?? []).join('\n'));
    setMaxAge(r.maxAgeSeconds ? String(r.maxAgeSeconds) : '');
  };

  const toggle = (m: string) => setMethods((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const allowedOrigins = parseList(origins);
    if (allowedOrigins.length === 0) return setError('Add at least one origin, such as https://app.example.com, or * for any site.');
    const bad = allowedOrigins.find((o) => o !== '*' && !/^https?:\/\/[^\s/]+$/.test(o.replace('*.', 'x.')));
    if (bad) return setError(`${bad} is not an origin. Use the scheme and host only, like https://app.example.com, without a path.`);
    if (methods.length === 0) return setError('Allow at least one HTTP method.');
    const age = maxAge ? Number(maxAge) : undefined;
    if (age != null && (!Number.isInteger(age) || age < 0)) return setError('Cache time must be a whole number of seconds.');
    setSubmitting(true);
    try {
      await onSubmit({
        id: initial?.id,
        allowedOrigins,
        allowedMethods: METHODS.filter((m) => methods.includes(m)),
        allowedHeaders: parseList(headers),
        exposeHeaders: parseList(expose),
        maxAgeSeconds: age,
      });
    } catch {
      // reported by the API interceptor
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
              <DialogTitle>{initial ? 'Edit CORS rule' : 'Add CORS rule'}</DialogTitle>
              <DialogDescription>Lets web pages on other sites call this bucket from the browser.</DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {!initial && (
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
            <Field label="Allowed origins" htmlFor="cors-origins" hint="One per line. Use * for any site, or *.example.com for every subdomain.">
              <Textarea id="cors-origins" value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://app.example.com" className="font-mono text-[13px]" />
            </Field>
            <fieldset>
              <legend className="mb-1.5 text-[13px] font-medium">Allowed methods</legend>
              <div className="flex flex-wrap gap-1.5">
                {METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="checkbox"
                    aria-checked={methods.includes(m)}
                    onClick={() => toggle(m)}
                    className={cn(
                      'h-8 rounded-[4px] border px-3 font-mono text-[12.5px] transition-colors',
                      methods.includes(m)
                        ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
                        : 'border-[var(--input)] hover:border-[var(--foreground)]',
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Allowed request headers" htmlFor="cors-headers" hint="* allows any header.">
                <Textarea id="cors-headers" value={headers} onChange={(e) => setHeaders(e.target.value)} placeholder="*" className="min-h-[64px] font-mono text-[13px]" />
              </Field>
              <Field label="Headers readable by the page" htmlFor="cors-expose" hint="ETag is needed for multipart uploads.">
                <Textarea id="cors-expose" value={expose} onChange={(e) => setExpose(e.target.value)} placeholder="ETag" className="min-h-[64px] font-mono text-[13px]" />
              </Field>
            </div>
            <Field label="Browsers may cache this answer for" htmlFor="cors-age">
              <div className="flex items-center gap-2 text-[13px]">
                <Input id="cors-age" type="number" min={0} value={maxAge} onChange={(e) => setMaxAge(e.target.value)} className="w-28" placeholder="600" />
                seconds
              </div>
            </Field>
            {error && <p role="alert" className="text-[13px] text-[var(--destructive)]">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {initial ? 'Save rule' : 'Add rule'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
