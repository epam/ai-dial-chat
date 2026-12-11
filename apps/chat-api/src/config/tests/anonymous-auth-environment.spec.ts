import { describe, expect, it } from 'vitest';
import { validate } from '../validation';

const baseConfig: Record<string, unknown> = {
  DIAL_CORE_URL: 'https://dial-core.example.com',
  AUTH_SESSION_SECRET: 'a'.repeat(64),
  AUTH_CALLBACK_BASE_URL: 'http://localhost:5000',
};

describe('AUTH_ANONYMOUS_ENABLED', () => {
  it('is off by default', () => {
    expect(validate(baseConfig).AUTH_ANONYMOUS_ENABLED).toBe(false);
  });

  it.each(['false', '0', 'no'])('stays off for %s', (value) => {
    expect(
      validate({ ...baseConfig, AUTH_ANONYMOUS_ENABLED: value })
        .AUTH_ANONYMOUS_ENABLED,
    ).toBe(false);
  });

  it('turns on with DIAL_API_KEY set', () => {
    expect(
      validate({
        ...baseConfig,
        AUTH_ANONYMOUS_ENABLED: 'true',
        DIAL_API_KEY: 'dial-key',
      }).AUTH_ANONYMOUS_ENABLED,
    ).toBe(true);
  });

  it.each([undefined, '', '   '])(
    'fails startup when DIAL_API_KEY is %j',
    (apiKey) => {
      expect(() =>
        validate({
          ...baseConfig,
          AUTH_ANONYMOUS_ENABLED: 'true',
          DIAL_API_KEY: apiKey,
        }),
      ).toThrow('DIAL_API_KEY must be set when AUTH_ANONYMOUS_ENABLED is true');
    },
  );
});
