import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseDialToolsetResource } from '../utils/toolset-mapper.util';

describe('parseDialToolsetResource', () => {
  it('splits an id into the bucket and the encoded path', () => {
    expect(
      parseDialToolsetResource('toolsets/bucket-1/C# Tools__1.0.0'),
    ).toEqual({ bucket: 'bucket-1', path: 'C%23%20Tools__1.0.0' });
  });

  it('returns undefined for a bare toolset name', () => {
    expect(parseDialToolsetResource('my-toolset')).toBeUndefined();
  });

  it.each([
    'toolsets/b?x=1/t',
    'toolsets/b#/t',
    'toolsets/b%3x/t',
    'toolsets/b c/t',
  ])(
    'refuses the bucket of %s, which the SDK would put into the URL raw',
    (id) => {
      expect(() => parseDialToolsetResource(id)).toThrow(BadRequestException);
    },
  );

  it('refuses an id without a bucket or a path', () => {
    expect(() => parseDialToolsetResource('toolsets/bucket-1')).toThrow(
      BadRequestException,
    );
  });
});
