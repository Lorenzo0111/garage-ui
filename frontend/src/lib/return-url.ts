/**
 * Returns the in-app path to go back to after login, or '/' when the
 * returnUrl query parameter is missing or could leave the app.
 *
 * URLSearchParams already decodes the value once; decoding it again would
 * turn an encoded object key ("%2F") into a different path and throw on a
 * lone "%". Only same-app absolute paths are accepted: "//host" and "/\host"
 * are protocol-relative to browsers, and react-router falls back to
 * window.location.assign() for a cross-origin target, which made the login
 * page an open redirect.
 */
export function safeReturnUrl(value: string | null | undefined): string {
  if (!value) return '/';
  if (!value.startsWith('/')) return '/';
  if (value.startsWith('//') || value.startsWith('/\\')) return '/';
  // Control characters (tabs, newlines) are stripped by URL parsers, which
  // can turn "/\t/host" into "//host".
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return '/';
  return value;
}
