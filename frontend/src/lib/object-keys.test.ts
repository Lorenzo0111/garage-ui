import { describe, expect, it } from 'vitest';
import { suggestCopyKey } from './object-keys';

describe('suggestCopyKey', () => {
  it('inserts "copy" before the extension', () => {
    expect(suggestCopyKey('photos/cat.jpg')).toBe('photos/cat copy.jpg');
  });
  it('appends to names without an extension or with a leading dot', () => {
    expect(suggestCopyKey('README')).toBe('README copy');
    expect(suggestCopyKey('cfg/.env')).toBe('cfg/.env copy');
  });
  it('renames folders', () => {
    expect(suggestCopyKey('a/b/')).toBe('a/b copy/');
  });
});
