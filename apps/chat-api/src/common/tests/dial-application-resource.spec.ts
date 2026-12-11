import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseDialApplicationResource } from '../utils/dial-application-resource';

describe('parseDialApplicationResource', () => {
  it('splits an id into the bucket and the encoded path', () => {
    expect(
      parseDialApplicationResource('applications/bucket-1/AI & Data/My App?'),
    ).toEqual({ bucket: 'bucket-1', path: 'AI%20%26%20Data/My%20App%3F' });
  });

  it('keeps a percent-encoded bucket, which cannot rewrite the URL', () => {
    expect(
      parseDialApplicationResource('applications/my%20bucket/app'),
    ).toEqual({ bucket: 'my%20bucket', path: 'app' });
  });

  it('returns undefined for a bare name and for an id without a path', () => {
    expect(parseDialApplicationResource('my-app__1.0.0')).toBeUndefined();
    expect(
      parseDialApplicationResource('applications/bucket-1'),
    ).toBeUndefined();
    expect(parseDialApplicationResource('applications//app')).toBeUndefined();
  });

  it.each([
    'applications/b?admin=1/app',
    'applications/b#/app',
    'applications/b%3x/app',
    'applications/b c/app',
    'applications/b:1/app',
  ])(
    'refuses the bucket of %s, which the SDK would put into the URL raw',
    (id) => {
      expect(() => parseDialApplicationResource(id)).toThrow(
        BadRequestException,
      );
    },
  );
});
