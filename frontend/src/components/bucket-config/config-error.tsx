import { Link } from 'react-router';
import { KeyRound, TriangleAlert } from 'lucide-react';
import { Notice } from '@/components/ui/section';
import { apiError } from '@/lib/api';

/**
 * Explains why a bucket configuration could not be read. The common case is
 * a bucket with no owner key: Garage only accepts CORS and lifecycle calls
 * signed by a key that has the owner flag on the bucket.
 */
export function ConfigError({ error, bucket, what }: { error: unknown; bucket: string; what: string }) {
  const { code, message } = apiError(error);
  if (code === 'NO_OWNER_KEY') {
    return (
      <Notice tone="warn" icon={<KeyRound className="text-[var(--warn)]" />} title={`No key can manage ${what} for this bucket`}>
        <p>
          Garage only accepts {what} changes signed by an access key with the <strong className="font-medium text-[var(--foreground)]">owner</strong> permission
          on the bucket, and none is attached to <span className="font-mono">{bucket}</span> yet.
        </p>
        <p>
          <Link to={`/buckets/${bucket}/permissions`}>Give a key the owner permission</Link>, then come back to this page.
        </p>
      </Notice>
    );
  }
  return (
    <Notice tone="danger" icon={<TriangleAlert className="text-[var(--destructive)]" />} title={`Could not read ${what}`}>
      <p>{message}</p>
    </Notice>
  );
}
