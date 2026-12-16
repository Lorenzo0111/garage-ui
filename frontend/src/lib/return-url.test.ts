import { describe, expect, it } from 'vitest';
import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it('keeps in-app paths as given', () => {
    expect(safeReturnUrl('/buckets/data')).toBe('/buckets/data');
    expect(safeReturnUrl('/buckets/b/objects?prefix=a%2Fb')).toBe('/buckets/b/objects?prefix=a%2Fb');
    expect(safeReturnUrl('/odd%path')).toBe('/odd%path');
  });

  it('falls back to the dashboard when missing', () => {
    expect(safeReturnUrl(null)).toBe('/');
    expect(safeReturnUrl(undefined)).toBe('/');
    expect(safeReturnUrl('')).toBe('/');
  });

  it('refuses anything that could leave the app', () => {
    for (const bad of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '/\t/evil.example',
      '/\n/evil.example',
      'evil.example',
    ]) {
      expect(safeReturnUrl(bad)).toBe('/');
    }
  });
});
