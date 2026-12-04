import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { assertValidOptionalBudget, BUDGET_HEADER } from './budget-header';

describe('assertValidOptionalBudget', () => {
  it('returns undefined when the header is absent', () => {
    expect(assertValidOptionalBudget(undefined)).toBeUndefined();
  });

  it.each(['PRJ/team-a', 'IMF/key:imf-app', 'ORG/user@example.com', 'a.b/c_d'])(
    'accepts %s unchanged',
    (value) => {
      expect(assertValidOptionalBudget(value)).toBe(value);
    },
  );

  it.each([
    ['one element', 'TKT-1'],
    ['three elements', 'a/b/c'],
    ['a percent sign', 'PRJ/team%20a'],
    ['a space', 'PRJ/team a'],
    ['an empty element', 'PRJ/'],
    ['an empty value', ''],
    ['non-ASCII text', 'PRJ/команда'],
  ])('rejects %s', (_name, value) => {
    expect(() => assertValidOptionalBudget(value)).toThrow(
      new BadRequestException(`${BUDGET_HEADER} header is invalid`),
    );
  });

  it('rejects a value over 256 characters', () => {
    const value = `PRJ/${'a'.repeat(253)}`;
    expect(value).toHaveLength(257);
    expect(() => assertValidOptionalBudget(value)).toThrow(BadRequestException);
  });

  it('accepts a value of exactly 256 characters', () => {
    const value = `PRJ/${'a'.repeat(252)}`;
    expect(value).toHaveLength(256);
    expect(assertValidOptionalBudget(value)).toBe(value);
  });

  it('rejects a repeated header', () => {
    expect(() => assertValidOptionalBudget(['PRJ/a', 'PRJ/b'])).toThrow(
      BadRequestException,
    );
  });
});
