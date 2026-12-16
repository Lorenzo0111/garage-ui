import type { CorsRule, LifecycleRule } from '@/types';
import { formatBytes } from '@/lib/file-utils';

/** JSON accepted by `aws s3api put-bucket-lifecycle-configuration`. */
export function lifecycleToAwsJson(rules: LifecycleRule[]) {
  return {
    Rules: rules.map((r) => {
      const conds: Record<string, unknown> = {};
      if (r.prefix) conds.Prefix = r.prefix;
      if (r.objectSizeGreaterThan) conds.ObjectSizeGreaterThan = r.objectSizeGreaterThan;
      if (r.objectSizeLessThan) conds.ObjectSizeLessThan = r.objectSizeLessThan;
      const filter = Object.keys(conds).length > 1 ? { And: conds } : conds;
      const out: Record<string, unknown> = { ID: r.id, Status: r.enabled ? 'Enabled' : 'Disabled', Filter: filter };
      if (r.expirationDays) out.Expiration = { Days: r.expirationDays };
      else if (r.expirationDate) out.Expiration = { Date: r.expirationDate.slice(0, 10) + 'T00:00:00Z' };
      if (r.abortIncompleteUploadsAfterDays) {
        out.AbortIncompleteMultipartUpload = { DaysAfterInitiation: r.abortIncompleteUploadsAfterDays };
      }
      return out;
    }),
  };
}

/** JSON accepted by `aws s3api put-bucket-cors`. */
export function corsToAwsJson(rules: CorsRule[]) {
  return {
    CORSRules: rules.map((r) => {
      const out: Record<string, unknown> = {};
      if (r.id) out.ID = r.id;
      out.AllowedOrigins = r.allowedOrigins;
      out.AllowedMethods = r.allowedMethods;
      if (r.allowedHeaders?.length) out.AllowedHeaders = r.allowedHeaders;
      if (r.exposeHeaders?.length) out.ExposeHeaders = r.exposeHeaders;
      if (r.maxAgeSeconds) out.MaxAgeSeconds = r.maxAgeSeconds;
      return out;
    }),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Plain-language description of which objects a rule applies to. */
export function describeScope(r: LifecycleRule): string {
  const parts: string[] = [];
  parts.push(r.prefix ? `Objects under ${r.prefix}` : 'All objects');
  if (r.objectSizeGreaterThan && r.objectSizeLessThan) {
    parts.push(`between ${formatBytes(r.objectSizeGreaterThan, 0)} and ${formatBytes(r.objectSizeLessThan, 0)}`);
  } else if (r.objectSizeGreaterThan) {
    parts.push(`larger than ${formatBytes(r.objectSizeGreaterThan, 0)}`);
  } else if (r.objectSizeLessThan) {
    parts.push(`smaller than ${formatBytes(r.objectSizeLessThan, 0)}`);
  }
  return parts.join(' ');
}

/** Plain-language description of what a rule does. */
export function describeActions(r: LifecycleRule): string[] {
  const out: string[] = [];
  if (r.expirationDays) out.push(`Delete ${plural(r.expirationDays, 'day')} after upload`);
  if (r.expirationDate) {
    const d = new Date(r.expirationDate);
    out.push(`Delete on ${d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })}`);
  }
  if (r.abortIncompleteUploadsAfterDays) {
    out.push(`Abort unfinished uploads after ${plural(r.abortIncompleteUploadsAfterDays, 'day')}`);
  }
  return out;
}

/** Splits a free-text list (one per line or comma separated) into values. */
export function parseList(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}
