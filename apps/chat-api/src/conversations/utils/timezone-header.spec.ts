import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  resolveOptionalTimezone,
  TIMEZONE_MAX_LENGTH,
} from './timezone-header';

describe('resolveOptionalTimezone', () => {
  it.each(['UTC', 'Europe/Warsaw', 'America/New_York', 'Etc/GMT+5'])(
    'returns supported timezone %s unchanged',
    (timezone) => {
      expect(resolveOptionalTimezone(timezone)).toBe(timezone);
    },
  );

  it('accepts an omitted timezone', () => {
    expect(resolveOptionalTimezone(undefined)).toBeUndefined();
  });

  it.each(['Etc/Unknown', 'Mars/Olympus'])(
    'drops well-formed timezone %j the runtime does not know',
    (timezone) => {
      expect(resolveOptionalTimezone(timezone)).toBeUndefined();
    },
  );

  it.each([
    '',
    'Europe Warsaw',
    'Europe//Warsaw',
    'Europe/Warsaw\nInjected',
    'A'.repeat(TIMEZONE_MAX_LENGTH + 1),
  ])('rejects malformed timezone %j', (timezone) => {
    expect(() => resolveOptionalTimezone(timezone)).toThrow(
      BadRequestException,
    );
  });

  it('rejects multiple timezone header values', () => {
    expect(() =>
      resolveOptionalTimezone(['Europe/Warsaw', 'Asia/Tokyo']),
    ).toThrow(BadRequestException);
  });
});
