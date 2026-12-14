import { describe, expect, it } from 'vitest';
import { AUTH_SIGN_IN_DISABLED_DIAL_CORE_URL, validate } from '../validation';

const signInDisabled: Record<string, unknown> = {
  AUTH_SIGN_IN_DISABLED: 'true',
};

describe('AUTH_SIGN_IN_DISABLED', () => {
  it('is off by default, so the sign-in variables stay required', () => {
    expect(() => validate({})).toThrow('Environment validation failed');
  });

  it('starts with no sign-in or DIAL Core variables', () => {
    const config = validate(signInDisabled);

    expect(config.AUTH_SIGN_IN_DISABLED).toBe(true);
    expect(config.AUTH_SESSION_SECRET).toMatch(/^[0-9a-f]{64}$/);
    expect(config.AUTH_CALLBACK_BASE_URL).toBe('http://localhost:5000');
    expect(config.CORS_ORIGIN).toBe('http://localhost:5000');
    expect(config.DIAL_CORE_URL).toBe(AUTH_SIGN_IN_DISABLED_DIAL_CORE_URL);
  });

  it('uses PORT for the placeholder origin', () => {
    expect(
      validate({ ...signInDisabled, PORT: '5100' }).AUTH_CALLBACK_BASE_URL,
    ).toBe('http://localhost:5100');
  });

  it('parses a padded PORT like ServerEnv does', () => {
    const config = validate({ ...signInDisabled, PORT: ' 5100 ' });

    expect(config.PORT).toBe(5100);
    expect(config.AUTH_CALLBACK_BASE_URL).toBe('http://localhost:5100');
  });

  it.each(['shadow', 'active'])(
    'requires DIAL_CORE_URL when MANAGED_CONFIG_MODE is %s',
    (mode) => {
      const managed = {
        ...signInDisabled,
        MANAGED_CONFIG_MODE: mode,
        MANAGED_CONFIG_INSTANCES: 'ai-dial-chat=chat-dev',
        MANAGED_CONFIG_API_KEY: 'managed-key',
        MANAGED_CONFIG_MAX_STALENESS_SECONDS: '600',
      };

      expect(() => validate(managed)).toThrow(
        'DIAL_CORE_URL must be set when AUTH_SIGN_IN_DISABLED is true and MANAGED_CONFIG_MODE is not off',
      );
      expect(
        validate({ ...managed, DIAL_CORE_URL: 'http://dial-core:8080' })
          .DIAL_CORE_URL,
      ).toBe('http://dial-core:8080');
    },
  );

  it('generates a different session secret per process start', () => {
    expect(validate(signInDisabled).AUTH_SESSION_SECRET).not.toBe(
      validate(signInDisabled).AUTH_SESSION_SECRET,
    );
  });

  it('keeps values the operator set', () => {
    const config = validate({
      ...signInDisabled,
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
    expect(
      validate({ AUTH_SIGN_IN_DISABLED: value }).AUTH_SIGN_IN_DISABLED,
    ).toBe(true);
  });

  it('stays off for false', () => {
    expect(() => validate({ AUTH_SIGN_IN_DISABLED: 'false' })).toThrow(
      'Environment validation failed',
    );
  });

  it.each(['1', 'yes', 'on'])('rejects %j instead of guessing', (value) => {
    expect(() => validate({ AUTH_SIGN_IN_DISABLED: value })).toThrow(
      'Environment validation failed',
    );
  });

  it('refuses to start next to anonymous mode', () => {
    expect(() =>
      validate({
        ...signInDisabled,
        AUTH_ANONYMOUS_ENABLED: 'true',
        DIAL_API_KEY: 'dial-key',
      }),
    ).toThrow(
      'AUTH_SIGN_IN_DISABLED cannot be combined with AUTH_ANONYMOUS_ENABLED',
    );
  });

  it('refuses to start next to header bearer-token auth', () => {
    expect(() =>
      validate({ ...signInDisabled, AUTH_HEADER_TOKEN_ENABLED: 'true' }),
    ).toThrow(
      'AUTH_SIGN_IN_DISABLED cannot be combined with AUTH_HEADER_TOKEN_ENABLED',
    );
  });

  it('says an empty AUTH_HEADER_TOKEN_ENABLED counts as on', () => {
    expect(() =>
      validate({ ...signInDisabled, AUTH_HEADER_TOKEN_ENABLED: '' }),
    ).toThrow(
      'AUTH_SIGN_IN_DISABLED cannot be combined with AUTH_HEADER_TOKEN_ENABLED (empty, which turns it on)',
    );
  });

  it('treats an empty AUTH_SIGN_IN_DISABLED as off', () => {
    expect(() => validate({ AUTH_SIGN_IN_DISABLED: '' })).toThrow(
      'Environment validation failed',
    );
  });

  it('refuses to start next to an identity provider', () => {
    expect(() =>
      validate({
        ...signInDisabled,
        AUTH_AUTH0_CLIENT_ID: 'client-id',
        AUTH_AUTH0_SECRET: 'client-secret',
        AUTH_AUTH0_HOST: 'tenant.auth0.com',
      }),
    ).toThrow(
      /AUTH_SIGN_IN_DISABLED cannot be combined with the auth0 identity provider/,
    );
  });
});
