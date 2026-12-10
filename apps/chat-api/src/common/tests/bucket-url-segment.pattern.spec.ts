import { describe, expect, it } from 'vitest';
import { BUCKET_URL_SEGMENT_PATTERN } from '../validators/bucket-name.pattern';

describe('BUCKET_URL_SEGMENT_PATTERN', () => {
  it.each([
    'bucket-1',
    'my.bucket',
    'Abc_123',
    'my%20bucket',
    'a%3Fb',
    '...',
    '.hidden',
  ])('accepts %s', (value) => {
    expect(BUCKET_URL_SEGMENT_PATTERN.test(value)).toBe(true);
  });

  it.each([
    '',
    'b?admin=1',
    'b#',
    'b c',
    'b/c',
    'b\\c',
    'b%3',
    'b%zz',
    '.',
    '..',
    '%2e',
    '%2E',
    '%2e%2e',
    '%2E.',
    '.%2e',
  ])('refuses %j', (value) => {
    expect(BUCKET_URL_SEGMENT_PATTERN.test(value)).toBe(false);
  });
});
