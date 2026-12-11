import { describe, expect, it } from 'vitest';
import { AUTH_DISABLED_DIAL_CORE_URL, validate } from '../validation';

const authDisabled: Record<string, unknown> = { AUTH_DISABLED: 'true' };

describe('AUTH_DISABLED', () => {
  it('is off by default, so the sign-in variables stay required', () => {
    expect(() => validate({})).toThrow('Environment validation failed');
  });

  it('starts with no sign-in or DIAL Core variables', () => {
    const config = validate(authDisabled);

    expect(config.AUTH_DISABLED).toBe(true);
    expect(config.AUTH_SESSION_SECRET).toMatch(/^[0-9a-f]{64}$/);
    expect(config.AUTH_CALLBACK_BASE_URL).toBe('http://localhost:5000');
    expect(config.CORS_ORIGIN).toBe('http://localhost:5000');
    expect(config.DIAL_CORE_URL).toBe(AUTH_DISABLED_DIAL_CORE_URL);
  });

  it('uses PORT for the placeholder origin', () => {
    expect(
      validate({ ...authDisabled, PORT: '5100' }).AUTH_CALLBACK_BASE_URL,
    ).toBe('http://localhost:5100');
  });

  it('generates a different session secret per process start', () => {
    expect(validate(authDisabled).AUTH_SESSION_SECRET).not.toBe(
      validate(authDisabled).AUTH_SESSION_SECRET,
    );
  });

  it('keeps values the operator set', () => {
    const config = validate({
      ...authDisabled,
      AUTH_SESSION_SECRET: 'a'.repeat(64),
      AUTH_CALLBACK_BASE_URL: 'https://cli.example.com',
      CORS_ORIGIN: 'https://app.example.com',
      DIAL_CORE_URL: 'http://dial-core:8080',
    });

    expect(config.AUTH_SESSION_SECRET).toBe('a'.repeat(64));
    expect(config.AUTH_CALLBACK_BASE_URL).toBe('https://cli.example.com');
    expect(config.CORS_ORIGIN).toBe('https://app.example.com');
    expect(config.DIAL_CORE_URL).toBe('http://dial-core:8080');
  });

  it.each(['True', ' true '])('turns on for %j', (value) => {
    expect(validate({ AUTH_DISABLED: value }).AUTH_DISABLED).toBe(true);
  });

  it('stays off for false', () => {
    expect(() => validate({ AUTH_DISABLED: 'false' })).toThrow(
      'Environment validation failed',
    );
  });

  it.each(['1', 'yes', 'on'])('rejects %j instead of guessing', (value) => {
    expect(() => validate({ AUTH_DISABLED: value })).toThrow(
      'Environment validation failed',
    );
  });

  it('refuses to start next to anonymous mode', () => {
    expect(() =>
      validate({
        ...authDisabled,
        AUTH_ANONYMOUS_ENABLED: 'true',
        DIAL_API_KEY: 'dial-key',
      }),
    ).toThrow('AUTH_DISABLED cannot be combined with AUTH_ANONYMOUS_ENABLED');
  });

  it('refuses to start next to header bearer-token auth', () => {
    expect(() =>
      validate({ ...authDisabled, AUTH_HEADER_TOKEN_ENABLED: 'true' }),
    ).toThrow(
      'AUTH_DISABLED cannot be combined with AUTH_HEADER_TOKEN_ENABLED',
    );
  });

  it('refuses to start next to an identity provider', () => {
    expect(() =>
      validate({
        ...authDisabled,
        AUTH_AUTH0_CLIENT_ID: 'client-id',
        AUTH_AUTH0_SECRET: 'client-secret',
        AUTH_AUTH0_HOST: 'tenant.auth0.com',
      }),
    ).toThrow(
      /AUTH_DISABLED cannot be combined with the auth0 identity provider/,
    );
  });
});
