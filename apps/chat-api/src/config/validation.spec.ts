import { describe, expect, it } from 'vitest';
import { UsageHistoryBudgetBreakdown } from '../usage-history/types/usage-history-budget-breakdown';
import { EXPLICIT_ENVIRONMENT_PROPERTY } from './explicit-environment';
import { validate } from './validation';

const validBaseConfig = {
  DIAL_CORE_URL: 'https://dial-core.example.com',
  AUTH_SESSION_SECRET: 'a'.repeat(64),
  AUTH_CALLBACK_BASE_URL: 'http://localhost:5000',
};

describe('validate - ALLOWED_IFRAME_ORIGINS', () => {
  it('defaults to an empty array when unset', () => {
    const config = validate(validBaseConfig);

    expect(config.ALLOWED_IFRAME_ORIGINS).toEqual([]);
  });

  it('parses a comma-separated list of valid https/http origins', () => {
    const config = validate({
      ...validBaseConfig,
      ALLOWED_IFRAME_ORIGINS: 'https://quickapps.test, http://localhost:4300',
    });

    expect(config.ALLOWED_IFRAME_ORIGINS).toEqual([
      'https://quickapps.test',
      'http://localhost:4300',
    ]);
  });

  it.each([
    [
      'rejects an entry with no protocol',
      { origins: 'quickapps.aks.dev.dial.parts' },
    ],
    [
      'rejects an entry with a disallowed protocol',
      { origins: 'ftp://quickapps.aks.dev.dial.parts' },
    ],
    [
      'rejects an entry with a path',
      { origins: 'https://quickapps.test/embed' },
    ],
    [
      'rejects an entry with a query string',
      { origins: 'https://quickapps.test?x=1' },
    ],
    [
      'rejects an entry containing CSP-breaking characters',
      { origins: "https://evil.example.com; script-src 'none'" },
    ],
    ['rejects a bare wildcard host', { origins: 'https://*' }],
    [
      'rejects a wildcard outside the leftmost label',
      { origins: 'https://foo.*.example.com' },
    ],
    [
      'rejects a wildcard entry with a path',
      { origins: 'https://*.example.com/embed' },
    ],
  ])('%s', (_name, { origins }) => {
    expect(() =>
      validate({
        ...validBaseConfig,
        ALLOWED_IFRAME_ORIGINS: origins,
      }),
    ).toThrow(/Environment validation failed/);
  });

  it('accepts a leading-wildcard-label origin pattern', () => {
    const config = validate({
      ...validBaseConfig,
      ALLOWED_IFRAME_ORIGINS: 'https://*.example.com',
    });

    expect(config.ALLOWED_IFRAME_ORIGINS).toEqual(['https://*.example.com']);
  });

  it('accepts a mixed list of exact and wildcard origins', () => {
    const config = validate({
      ...validBaseConfig,
      ALLOWED_IFRAME_ORIGINS: 'https://quickapps.test,https://*.example.com',
    });

    expect(config.ALLOWED_IFRAME_ORIGINS).toEqual([
      'https://quickapps.test',
      'https://*.example.com',
    ]);
  });
});

describe('validate - explicit environment presence', () => {
  it('attaches the raw names as a non-enumerable property', () => {
    const config = validate({
      ...validBaseConfig,
      SCHEDULED_TASKS_ENABLED: '',
      USAGE_LIMITS_WARNING_THRESHOLD_PERCENT: '75',
    });
    const names: unknown = Reflect.get(config, EXPLICIT_ENVIRONMENT_PROPERTY);

    expect(names).toBeInstanceOf(Set);
    expect((names as Set<string>).has('SCHEDULED_TASKS_ENABLED')).toBe(true);
    expect(
      (names as Set<string>).has('USAGE_LIMITS_WARNING_THRESHOLD_PERCENT'),
    ).toBe(true);
    expect(Object.keys(config)).not.toContain(EXPLICIT_ENVIRONMENT_PROPERTY);
  });

  it('does not mark a typed default or a derived fallback as explicit', () => {
    const config = validate(validBaseConfig);
    const names = Reflect.get(
      config,
      EXPLICIT_ENVIRONMENT_PROPERTY,
    ) as Set<string>;

    expect(config.SCHEDULED_TASKS_ENABLED).toBe(false);
    expect(names.has('SCHEDULED_TASKS_ENABLED')).toBe(false);
    expect(config.CORS_ORIGIN).toBe(validBaseConfig.AUTH_CALLBACK_BASE_URL);
    expect(names.has('CORS_ORIGIN')).toBe(false);
  });
});

describe('validate - CLIENT_CONFIG_APP_IDS', () => {
  it.each([undefined, '', ' , '])('defaults %j to ai-dial-chat', (value) => {
    const config = validate({
      ...validBaseConfig,
      ...(value === undefined ? {} : { CLIENT_CONFIG_APP_IDS: value }),
    });

    expect(config.CLIENT_CONFIG_APP_IDS).toEqual(['ai-dial-chat']);
  });

  it('trims entries and drops repeats, keeping the first position', () => {
    const config = validate({
      ...validBaseConfig,
      CLIENT_CONFIG_APP_IDS: ' launchpad , ai-dial-chat,launchpad ,,',
    });

    expect(config.CLIENT_CONFIG_APP_IDS).toEqual(['launchpad', 'ai-dial-chat']);
  });

  it.each([
    ['launchpad,chat-ui', ['launchpad', 'ai-dial-chat']],
    ['chat-ui,ai-dial-chat', ['ai-dial-chat']],
    ['ai-dial-chat,launchpad,chat-ui', ['ai-dial-chat', 'launchpad']],
  ])(
    'replaces the legacy chat-ui in %j before dropping repeats',
    (value, expected) => {
      const config = validate({
        ...validBaseConfig,
        CLIENT_CONFIG_APP_IDS: value,
      });

      expect(config.CLIENT_CONFIG_APP_IDS).toEqual(expected);
    },
  );

  it('accepts a 63-character identifier', () => {
    const id = `a${'b'.repeat(62)}`;
    const config = validate({ ...validBaseConfig, CLIENT_CONFIG_APP_IDS: id });

    expect(config.CLIENT_CONFIG_APP_IDS).toEqual([id]);
  });

  it.each(['ai-dial-chat,Bad_Id', '-x', `a${'b'.repeat(63)}`, 'chat ui'])(
    'fails startup for %j, naming only the variable',
    (value) => {
      const secret = 'a'.repeat(64);
      let message = '';
      try {
        validate({ ...validBaseConfig, CLIENT_CONFIG_APP_IDS: value });
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toMatch(/^Environment validation failed:/);
      expect(message).toContain('CLIENT_CONFIG_APP_IDS');
      expect(message).not.toContain(secret);
      expect(message).not.toContain('dial-core.example.com');
    },
  );

  it('allows 16 identifiers and rejects 17', () => {
    const ids = (count: number) =>
      Array.from({ length: count }, (_, index) => `app-${index}`).join(',');

    expect(
      validate({ ...validBaseConfig, CLIENT_CONFIG_APP_IDS: ids(16) })
        .CLIENT_CONFIG_APP_IDS,
    ).toHaveLength(16);
    expect(() =>
      validate({ ...validBaseConfig, CLIENT_CONFIG_APP_IDS: ids(17) }),
    ).toThrow(/CLIENT_CONFIG_APP_IDS must list at most 16/);
  });
});

describe('validate - DIAL Analytics', () => {
  it('leaves ANALYTICS_URL unset and defaults ANALYTICS_TIMEOUT_MS to 10000', () => {
    const config = validate(validBaseConfig);

    expect(config.ANALYTICS_URL).toBeUndefined();
    expect(config.ANALYTICS_TIMEOUT_MS).toBe(10_000);
  });

  it('accepts an in-cluster analytics URL and a numeric timeout', () => {
    const config = validate({
      ...validBaseConfig,
      ANALYTICS_URL: 'http://ai-dial-analytics:8080',
      ANALYTICS_TIMEOUT_MS: '5000',
    });

    expect(config.ANALYTICS_URL).toBe('http://ai-dial-analytics:8080');
    expect(config.ANALYTICS_TIMEOUT_MS).toBe(5000);
  });

  it.each(['abc', '500'])(
    'fails startup for ANALYTICS_TIMEOUT_MS=%s',
    (value) => {
      expect(() =>
        validate({ ...validBaseConfig, ANALYTICS_TIMEOUT_MS: value }),
      ).toThrow(/ANALYTICS_TIMEOUT_MS/);
    },
  );

  it('fails startup for an ANALYTICS_URL that is not a URL', () => {
    expect(() =>
      validate({ ...validBaseConfig, ANALYTICS_URL: 'not a url' }),
    ).toThrow(/ANALYTICS_URL/);
  });

  it('defaults ANALYTICS_BUDGET_BREAKDOWN to model when unset', () => {
    expect(validate(validBaseConfig).ANALYTICS_BUDGET_BREAKDOWN).toBe(
      UsageHistoryBudgetBreakdown.Model,
    );
  });

  /* Read as unset: the service and the registry default then give `model`. */
  it('accepts an empty ANALYTICS_BUDGET_BREAKDOWN as unset', () => {
    expect(
      validate({ ...validBaseConfig, ANALYTICS_BUDGET_BREAKDOWN: '' })
        .ANALYTICS_BUDGET_BREAKDOWN,
    ).toBeUndefined();
  });

  it.each(['model', 'root', 'root_nested'])(
    'accepts ANALYTICS_BUDGET_BREAKDOWN=%s',
    (value) => {
      expect(
        validate({ ...validBaseConfig, ANALYTICS_BUDGET_BREAKDOWN: value })
          .ANALYTICS_BUDGET_BREAKDOWN,
      ).toBe(value);
    },
  );

  it.each(['roots', 'ROOT', 'deployment'])(
    'fails startup for ANALYTICS_BUDGET_BREAKDOWN=%s, naming the valid values',
    (value) => {
      expect(() =>
        validate({ ...validBaseConfig, ANALYTICS_BUDGET_BREAKDOWN: value }),
      ).toThrow(
        /ANALYTICS_BUDGET_BREAKDOWN must be model, root or root_nested/,
      );
    },
  );
});

describe('validate - AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN', () => {
  it.each([
    ['true', true],
    ['TRUE', true],
    ['false', false],
    [' False ', false],
  ])('reads %j as %s', (raw, expected) => {
    const config = validate({
      ...validBaseConfig,
      AUTH_KEYCLOAK_REUSABLE_REFRESH_TOKEN: raw,
    });

    expect(config.AUTH_KEYCLOAK_REUSABLE_REFRESH_TOKEN).toBe(expected);
  });

  it('leaves the variable unset by default', () => {
    expect(validate(validBaseConfig).AUTH_OKTA_REUSABLE_REFRESH_TOKEN).toBe(
      undefined,
    );
  });

  it.each(['yes', '1', 'on'])(
    'fails boot for %j, naming the variable and the accepted values',
    (raw) => {
      expect(() =>
        validate({
          ...validBaseConfig,
          AUTH_OKTA_REUSABLE_REFRESH_TOKEN: raw,
        }),
      ).toThrow(/AUTH_OKTA_REUSABLE_REFRESH_TOKEN must be true or false/);
    },
  );
});
