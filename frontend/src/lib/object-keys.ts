/** "photos/cat.jpg" → "photos/cat copy.jpg"; "photos/" → "photos copy/". */
export function suggestCopyKey(key: string): string {
  if (key.endsWith('/')) return `${key.slice(0, -1)} copy/`;
  const slash = key.lastIndexOf('/');
  const dir = key.slice(0, slash + 1);
  const name = key.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return `${dir}${name} copy`;
  return `${dir}${name.slice(0, dot)} copy${name.slice(dot)}`;
}

/** Human-readable duration for presigned link lifetimes. */
export const LINK_LIFETIMES: { label: string; seconds: number }[] = [
  { label: '15 minutes', seconds: 900 },
  { label: '1 hour', seconds: 3600 },
  { label: '1 day', seconds: 86400 },
  { label: '7 days, the S3 maximum', seconds: 604800 },
];
