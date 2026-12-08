import { describe, expect, it } from 'vitest';
import { validate } from '../validation';

const baseConfig: Record<string, unknown> = {
  DIAL_CORE_URL: 'https://dial-core.example.com',
  AUTH_SESSION_SECRET: 'a'.repeat(64),
  AUTH_CALLBACK_BASE_URL: 'http://localhost:5000',
};

const validateTargets = (value: unknown) =>
  validate({ ...baseConfig, ONBOARDING_HINT_EXTRA_TARGETS: value })
    .ONBOARDING_HINT_EXTRA_TARGETS;

const captureError = (value: unknown): string => {
  try {
    validateTargets(value);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected validation to fail');
};

describe('ONBOARDING_HINT_EXTRA_TARGETS', () => {
  it('defaults to no extra targets when unset', () => {
    expect(validate({ ...baseConfig }).ONBOARDING_HINT_EXTRA_TARGETS).toEqual(
      [],
    );
  });

  it.each(['', '   ', '[]'])('resolves %j to no extra targets', (value) => {
    expect(validateTargets(value)).toEqual([]);
  });

  it('trims and de-duplicates the names, keeping a built-in one', () => {
    expect(
      validateTargets('["models", " models-search ", "models", "new-chat"]'),
    ).toEqual(['models', 'models-search', 'new-chat']);
  });

  it('accepts a name of 64 characters and a list of 100 names', () => {
    const names = Array.from({ length: 100 }, (_, index) => `target-${index}`);
    names[0] = 'a'.repeat(64);

    expect(validateTargets(JSON.stringify(names))).toEqual(names);
  });

  it.each([
    ['a selector', '["#models"]'],
    ['upper case', '["Models"]'],
    ['a space', '["models search"]'],
    ['a leading hyphen', '["-models"]'],
    ['a double hyphen', '["models--search"]'],
    ['a blank name', '[""]'],
  ])('fails startup for %s', (_label, value) => {
    expect(captureError(value)).toContain('ONBOARDING_HINT_EXTRA_TARGETS');
  });

  it('fails startup for a name longer than 64 characters', () => {
    expect(captureError(JSON.stringify(['a'.repeat(65)]))).toContain(
      'ONBOARDING_HINT_EXTRA_TARGETS',
    );
  });

  it('fails startup for more than 100 names', () => {
    const names = Array.from({ length: 101 }, (_, index) => `target-${index}`);

    expect(captureError(JSON.stringify(names))).toContain(
      'ONBOARDING_HINT_EXTRA_TARGETS',
    );
  });

  it.each([
    ['a comma-separated list', 'models,models-search'],
    ['a JSON object', '{"a":1}'],
    ['a JSON string', '"models"'],
    ['a non-string entry', '["models", 1]'],
  ])('fails startup for %s', (_label, value) => {
    expect(captureError(value)).toContain('ONBOARDING_HINT_EXTRA_TARGETS');
  });
});
