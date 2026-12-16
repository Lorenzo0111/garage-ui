import { describe, expect, it } from 'vitest';
import { corsToAwsJson, describeActions, describeScope, lifecycleToAwsJson, parseList } from './s3-config';

describe('lifecycleToAwsJson', () => {
  it('uses a plain filter for one condition and And for several', () => {
    const json = lifecycleToAwsJson([
      { id: 'a', enabled: true, prefix: 'logs/', expirationDays: 7 },
      { id: 'b', enabled: false, prefix: 'tmp/', objectSizeGreaterThan: 1024, expirationDate: '2027-01-02T15:00:00Z' },
      { id: 'c', enabled: true, abortIncompleteUploadsAfterDays: 3 },
    ]);
    expect(json.Rules[0]).toEqual({ ID: 'a', Status: 'Enabled', Filter: { Prefix: 'logs/' }, Expiration: { Days: 7 } });
    expect(json.Rules[1]).toEqual({
      ID: 'b',
      Status: 'Disabled',
      Filter: { And: { Prefix: 'tmp/', ObjectSizeGreaterThan: 1024 } },
      Expiration: { Date: '2027-01-02T00:00:00Z' },
    });
    expect(json.Rules[2]).toEqual({
      ID: 'c',
      Status: 'Enabled',
      Filter: {},
      AbortIncompleteMultipartUpload: { DaysAfterInitiation: 3 },
    });
  });
});

describe('corsToAwsJson', () => {
  it('omits empty optional lists', () => {
    expect(corsToAwsJson([{ allowedOrigins: ['*'], allowedMethods: ['GET'], allowedHeaders: [] }])).toEqual({
      CORSRules: [{ AllowedOrigins: ['*'], AllowedMethods: ['GET'] }],
    });
  });
});

describe('rule descriptions', () => {
  it('describes scope and actions in words', () => {
    expect(describeScope({ id: 'x', enabled: true })).toBe('All objects');
    expect(describeScope({ id: 'x', enabled: true, prefix: 'a/', objectSizeLessThan: 1024 * 1024 })).toBe('Objects under a/ smaller than 1 MB');
    expect(describeActions({ id: 'x', enabled: true, expirationDays: 1, abortIncompleteUploadsAfterDays: 2 })).toEqual([
      'Delete 1 day after upload',
      'Abort unfinished uploads after 2 days',
    ]);
  });
});

describe('parseList', () => {
  it('splits on lines and commas and drops blanks', () => {
    expect(parseList('https://a.example\n https://b.example, ,\n')).toEqual(['https://a.example', 'https://b.example']);
  });
});
