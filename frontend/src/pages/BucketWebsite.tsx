import { useState } from 'react';
import { useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { useBuckets } from '@/hooks/useApi';
import { bucketsApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Field, Notice, PageBody } from '@/components/ui/section';
import { Section } from '@/components/ui/section';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from 'sonner';

export function BucketWebsite() {
  const { bucketName = '' } = useParams<{ bucketName: string }>();
  const queryClient = useQueryClient();
  const { data: buckets = [], isLoading } = useBuckets();
  const bucket = buckets.find((b) => b.name === bucketName);

  const [enabled, setEnabled] = useState(false);
  const [indexDocument, setIndexDocument] = useState('index.html');
  const [errorDocument, setErrorDocument] = useState('');
  const [saving, setSaving] = useState(false);

  // Sync local form state whenever the underlying bucket changes (adjust
  // during render, not an effect). Starts at null so the first render with
  // bucket data populates the form.
  const websiteKey = bucket
    ? JSON.stringify([
        bucket.name,
        bucket.websiteAccess,
        bucket.websiteConfig?.indexDocument ?? null,
        bucket.websiteConfig?.errorDocument ?? null,
      ])
    : null;
  const [prevWebsiteKey, setPrevWebsiteKey] = useState<string | null>(null);
  if (bucket && websiteKey !== prevWebsiteKey) {
    setPrevWebsiteKey(websiteKey);
    setEnabled(bucket.websiteAccess);
    setIndexDocument(bucket.websiteConfig?.indexDocument ?? 'index.html');
    setErrorDocument(bucket.websiteConfig?.errorDocument ?? '');
  }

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

  const wasEnabled = bucket.websiteAccess;
  const disabling = wasEnabled && !enabled;

  const handleReset = () => {
    setEnabled(bucket.websiteAccess);
    setIndexDocument(bucket.websiteConfig?.indexDocument ?? 'index.html');
    setErrorDocument(bucket.websiteConfig?.errorDocument ?? '');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await bucketsApi.updateBucketWebsite(bucketName, {
        enabled,
        indexDocument: enabled ? indexDocument : undefined,
        errorDocument: enabled && errorDocument ? errorDocument : undefined,
      });
      await queryClient.invalidateQueries({ queryKey: ['buckets'] });
      toast.success(disabling ? 'Turned off the website' : 'Saved website settings');
    } catch {
      // error toast handled by axios interceptor
    } finally {
      setSaving(false);
    }
  };

  const saveDisabled = saving || (enabled && !indexDocument);

  return (
    <PageBody>
      <Section
        title="Static website"
        description="Garage's web endpoint serves the bucket's objects as a public website, with no S3 signature needed."
      >
        <form
          className="max-w-xl space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!saveDisabled) void handleSave();
          }}
        >
          <label className="flex items-center gap-3">
            <Switch checked={enabled} onCheckedChange={setEnabled} />
            <span>
              <span className="block text-[13.5px] font-medium">Serve this bucket as a website</span>
              <span className="block text-[12.5px] text-[var(--muted-foreground)]">
                Anyone who knows the address can read every object in it.
              </span>
            </span>
          </label>

          {enabled && (
            <>
              <Field label="Index document" htmlFor="web-index" hint="Served for a request that ends in a folder, such as / or /blog/.">
                <Input id="web-index" value={indexDocument} onChange={(e) => setIndexDocument(e.target.value)} placeholder="index.html" className="font-mono text-[13px]" required />
              </Field>
              <Field label="Error document" htmlFor="web-error" hint="Served with a 404 when nothing matches. Leave empty for Garage's default page.">
                <Input id="web-error" value={errorDocument} onChange={(e) => setErrorDocument(e.target.value)} placeholder="404.html" className="font-mono text-[13px]" />
              </Field>
              <Notice tone="info">
                Garage picks the bucket from the request's host name. Point a domain at the web endpoint and add the
                same domain as a global name on the Settings tab, or use the bucket name under the root domain set in
                garage.toml.
              </Notice>
            </>
          )}

          {disabling && (
            <Notice tone="warn">Saving takes the site offline. The objects stay in the bucket.</Notice>
          )}

          <div className="flex gap-2">
            <Button type="submit" variant={disabling ? 'destructive' : 'primary'} disabled={saveDisabled}>
              {saving ? 'Saving…' : disabling ? 'Turn off website' : 'Save changes'}
            </Button>
            <Button type="button" variant="ghost" onClick={handleReset} disabled={saving}>
              Discard changes
            </Button>
          </div>
        </form>
      </Section>
    </PageBody>
  );
}
