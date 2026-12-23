import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validate } from '../validation';

const baseConfig: Record<string, unknown> = {
  DIAL_CORE_URL: 'https://dial-core.example.com',
  AUTH_SESSION_SECRET: 'a'.repeat(64),
  AUTH_CALLBACK_BASE_URL: 'http://localhost:5000',
};

describe('validate', () => {
  it('leaves event selection absent unless UI_EVENT is configured', () => {
    expect(validate({ ...baseConfig }).UI_EVENT).toBeUndefined();
  });

  it.each(['none', 'halloween', 'new-year', 'product-launch-2027'])(
    'accepts the lowercase event ID %s',
    (eventId) => {
      expect(validate({ ...baseConfig, UI_EVENT: eventId }).UI_EVENT).toBe(
        eventId,
      );
    },
  );

  it.each([
    '',
    ' ',
    'Halloween',
    'new_year',
    '-event',
    'event-',
    'new--year',
    '../halloween',
    'new year',
  ])('rejects invalid UI_EVENT %j at startup', (eventId) => {
    expect(() => validate({ ...baseConfig, UI_EVENT: eventId })).toThrow(
      /UI_EVENT/,
    );
  });

  it('defaults UI_EVENT_ENABLED_BY_DEFAULT to true when unset', () => {
    expect(validate({ ...baseConfig }).UI_EVENT_ENABLED_BY_DEFAULT).toBe(true);
  });

  it.each([
    ['false', false],
    ['0', false],
    ['no', false],
    ['FALSE', false],
    [' false ', false],
    ['true', true],
    ['1', true],
    ['yes', true],
  ])('parses UI_EVENT_ENABLED_BY_DEFAULT=%j as %s', (rawValue, expected) => {
    expect(
      validate({ ...baseConfig, UI_EVENT_ENABLED_BY_DEFAULT: rawValue })
        .UI_EVENT_ENABLED_BY_DEFAULT,
    ).toBe(expected);
  });

  describe('celebration delivery policy', () => {
    it('defaults to bundled, revision 0 and empty lists', () => {
      const config = validate({ ...baseConfig });
      expect(config.UI_EVENT_DELIVERY_MODE).toBe('bundled');
      expect(config.UI_EVENT_DELIVERY_REVISION).toBe('0');
      expect(config.UI_EVENT_EXTERNAL_SCENES).toEqual([]);
      expect(config.UI_EVENT_EXTERNAL_EVENTS).toEqual([]);
    });

    it('accepts a valid policy and trims and de-duplicates the lists', () => {
      const config = validate({
        ...baseConfig,
        UI_EVENT_DELIVERY_MODE: 'prefer-external',
        UI_EVENT_DELIVERY_REVISION: '2026-11-15.1',
        UI_EVENT_EXTERNAL_SCENES:
          ' new-year/snowman-delivery , new-year/snowman-delivery,,',
        UI_EVENT_EXTERNAL_EVENTS: 'company-anniversary, company-anniversary',
      });
      expect(config.UI_EVENT_DELIVERY_MODE).toBe('prefer-external');
      expect(config.UI_EVENT_DELIVERY_REVISION).toBe('2026-11-15.1');
      expect(config.UI_EVENT_EXTERNAL_SCENES).toEqual([
        'new-year/snowman-delivery',
      ]);
      expect(config.UI_EVENT_EXTERNAL_EVENTS).toEqual(['company-anniversary']);
    });

    it.each([
      ['UI_EVENT_DELIVERY_MODE', 'external'],
      ['UI_EVENT_DELIVERY_REVISION', 'rev 1'],
      ['UI_EVENT_DELIVERY_REVISION', 'x'.repeat(65)],
      ['UI_EVENT_EXTERNAL_SCENES', 'new-year/Snowman'],
      ['UI_EVENT_EXTERNAL_SCENES', 'new-year'],
      ['UI_EVENT_EXTERNAL_SCENES', 'new-year/snowman/extra'],
      ['UI_EVENT_EXTERNAL_SCENES', `new-year/${'a'.repeat(65)}`],
      ['UI_EVENT_EXTERNAL_EVENTS', 'Company_Anniversary'],
      ['UI_EVENT_EXTERNAL_EVENTS', 'a'.repeat(65)],
    ])('rejects %s=%j at startup', (key, value) => {
      expect(() => validate({ ...baseConfig, [key]: value })).toThrow(
        new RegExp(key),
      );
    });

    it('rejects more than 64 distinct entries', () => {
      const events = Array.from({ length: 65 }, (_, i) => `event-${i}`);
      expect(() =>
        validate({ ...baseConfig, UI_EVENT_EXTERNAL_EVENTS: events.join(',') }),
      ).toThrow(/UI_EVENT_EXTERNAL_EVENTS/);
      expect(
        validate({
          ...baseConfig,
          UI_EVENT_EXTERNAL_EVENTS: [...events.slice(0, 64), 'event-0'].join(
            ',',
          ),
        }).UI_EVENT_EXTERNAL_EVENTS,
      ).toHaveLength(64);
    });
  });

  it('defaults external connections to an empty allowlist', () => {
    expect(validate({ ...baseConfig }).ALLOWED_CONNECT_ORIGINS).toEqual([]);
    expect(
      validate({ ...baseConfig, ALLOWED_CONNECT_ORIGINS: '' })
        .ALLOWED_CONNECT_ORIGINS,
    ).toEqual([]);
  });

  it('accepts comma-separated connection origins and subdomain patterns', () => {
    expect(
      validate({
        ...baseConfig,
        ALLOWED_CONNECT_ORIGINS:
          ' https://documents.example.com, https://*.example.org:8443, http://localhost:4207, ',
      }).ALLOWED_CONNECT_ORIGINS,
    ).toEqual([
      'https://documents.example.com',
      'https://*.example.org:8443',
      'http://localhost:4207',
    ]);
  });

  it.each([
    '*',
    'https:',
    'https://documents.example.com/file.pdf',
    'https://documents.example.com?query=1',
    'https://documents.example.com#fragment',
    'https://user:password@documents.example.com',
    'https://documents.example.com;script-src *',
    'https://documents.example.com\r\nX-Injected: yes',
    'https://documents.example.com https://other.example.com',
    'https://*.example.*',
    'javascript:alert(1)',
  ])('rejects unsafe connection origin %s', (ALLOWED_CONNECT_ORIGINS) => {
    expect(() => validate({ ...baseConfig, ALLOWED_CONNECT_ORIGINS })).toThrow(
      /ALLOWED_CONNECT_ORIGINS/,
    );
  });

  describe.each([
    'CONTENT_IMAGE_ALLOWED_ORIGINS',
    'UI_IMAGE_ALLOWED_ORIGINS',
  ] as const)('%s', (name) => {
    it('defaults to an empty allowlist', () => {
      expect(validate({ ...baseConfig })[name]).toEqual([]);
      expect(validate({ ...baseConfig, [name]: '' })[name]).toEqual([]);
    });

    it('accepts comma-separated origins and subdomain patterns', () => {
      expect(
        validate({
          ...baseConfig,
          [name]: ' https://img.example.com, https://*.cdn.example.org:8443, ',
        })[name],
      ).toEqual(['https://img.example.com', 'https://*.cdn.example.org:8443']);
    });

    it.each([
      '*',
      'https:',
      'https://img.example.com/path',
      'https://img.example.com?query=1',
      'https://img.example.com#fragment',
      'https://user:password@img.example.com',
      'https://img.example.com;img-src *',
      'https://img.example.com https://other.example.com',
      'https://img.example.com:65536',
      'https://valid.example.com,https://img.example.com:99999',
    ])('rejects unsafe origin %s naming the variable', (value) => {
      expect(() => validate({ ...baseConfig, [name]: value })).toThrow(
        new RegExp(name),
      );
    });
  });

  it('keeps the two image lists independent and ignores the retired variable', () => {
    const result = validate({
      ...baseConfig,
      UI_IMAGE_ALLOWED_ORIGINS: 'https://avatars.example.com',
      MARKDOWN_IMAGE_ALLOWED_ORIGINS: 'https://old.example.com',
    });

    expect(result.UI_IMAGE_ALLOWED_ORIGINS).toEqual([
      'https://avatars.example.com',
    ]);
    expect(result.CONTENT_IMAGE_ALLOWED_ORIGINS).toEqual([]);
  });

  it('defaults the rolling session lifetime to thirty days and accepts an override', () => {
    expect(validate({ ...baseConfig }).AUTH_SESSION_MAX_AGE_SECONDS).toBe(
      2592000,
    );
    expect(
      validate({ ...baseConfig, AUTH_SESSION_MAX_AGE_SECONDS: '3600' })
        .AUTH_SESSION_MAX_AGE_SECONDS,
    ).toBe(3600);
  });

  it.each(['', '0', '-1', '1.5', '3600seconds', 'Infinity', '2147483648'])(
    'rejects invalid session lifetime %s',
    (AUTH_SESSION_MAX_AGE_SECONDS) => {
      expect(() =>
        validate({ ...baseConfig, AUTH_SESSION_MAX_AGE_SECONDS }),
      ).toThrow(/AUTH_SESSION_MAX_AGE_SECONDS/);
    },
  );

  it('defaults CSP to enforcement and accepts an explicit report-only rollback', () => {
    expect(validate({ ...baseConfig }).CSP_MODE).toBe('enforce');
    expect(validate({ ...baseConfig, CSP_MODE: 'report-only' }).CSP_MODE).toBe(
      'report-only',
    );
  });

  it('rejects an unsupported CSP mode', () => {
    expect(() => validate({ ...baseConfig, CSP_MODE: 'off' })).toThrow();
  });

  it('accepts an HTTPS CSP reporting destination', () => {
    const uri = 'https://reports.example.com/csp?deployment=chat';
    expect(
      validate({ ...baseConfig, CSP_REPORT_URI: uri }).CSP_REPORT_URI,
    ).toBe(uri);
  });

  it.each([
    'http://reports.example.com/csp',
    'https://user:password@reports.example.com/csp',
    'https://reports.example.com/csp;script-src *',
    'https://reports.example.com/csp;script-src',
    'https://reports.example.com/csp"',
    'https://reports.example.com/csp\r\nX-Injected: yes',
    'https://reports.example.com/csp#fragment',
  ])('rejects unsafe CSP reporting destination %s', (uri) => {
    expect(() => validate({ ...baseConfig, CSP_REPORT_URI: uri })).toThrow();
  });
  it('boots successfully with a minimal valid config', () => {
    expect(() => validate({ ...baseConfig })).not.toThrow();
  });

  it.each([
    'ARCHIVE_UPLOAD_MAX_BYTES',
    'ARCHIVE_UPLOAD_MAX_FILES',
    'ARCHIVE_UPLOAD_MAX_UNCOMPRESSED_BYTES',
    'ARCHIVE_UPLOAD_TIMEOUT_MS',
  ])('fails fast at boot when %s is set to a non-numeric value', (key) => {
    expect(() => validate({ ...baseConfig, [key]: 'not-a-number' })).toThrow(
      /Environment validation failed/,
    );
  });

  it('accepts a supported log level', () => {
    expect(() => validate({ ...baseConfig, LOG_LEVEL: 'debug' })).not.toThrow();
  });

  it('fails fast at boot when LOG_LEVEL is unsupported', () => {
    expect(() => validate({ ...baseConfig, LOG_LEVEL: 'trace' })).toThrow(
      /Environment validation failed/,
    );
  });

  it('defaults ADMIN_ROLE_NAMES to ["admin"] when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.ADMIN_ROLE_NAMES).toEqual(['admin']);
  });

  it('parses a comma-separated ADMIN_ROLE_NAMES list', () => {
    const config = validate({
      ...baseConfig,
      ADMIN_ROLE_NAMES: 'super-admin, admin',
    });
    expect(config.ADMIN_ROLE_NAMES).toEqual(['super-admin', 'admin']);
  });

  it('defaults DIAL_ROLES_FIELD to "dial_roles" when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.DIAL_ROLES_FIELD).toBe('dial_roles');
  });

  it('parses a comma-separated AUTH_AUTH0_ADMIN_ROLE_NAMES list', () => {
    const config = validate({
      ...baseConfig,
      AUTH_AUTH0_ADMIN_ROLE_NAMES: 'super-admin, admin',
    });
    expect(config.AUTH_AUTH0_ADMIN_ROLE_NAMES).toEqual([
      'super-admin',
      'admin',
    ]);
  });

  it('accepts a valid AUTH_POST_LOGOUT_REDIRECT_URI', () => {
    expect(() =>
      validate({
        ...baseConfig,
        AUTH_POST_LOGOUT_REDIRECT_URI: 'https://chat.example.com',
      }),
    ).not.toThrow();
  });

  it('defaults AUTH_POST_LOGOUT_REDIRECT_URI to AUTH_CALLBACK_BASE_URL when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.AUTH_POST_LOGOUT_REDIRECT_URI).toBe(
      baseConfig['AUTH_CALLBACK_BASE_URL'],
    );
  });

  it('keeps an explicit AUTH_POST_LOGOUT_REDIRECT_URI over the AUTH_CALLBACK_BASE_URL default', () => {
    const config = validate({
      ...baseConfig,
      AUTH_POST_LOGOUT_REDIRECT_URI: 'https://accounts.example.com/signed-out',
    });
    expect(config.AUTH_POST_LOGOUT_REDIRECT_URI).toBe(
      'https://accounts.example.com/signed-out',
    );
  });

  it('defaults CORS_ORIGIN to AUTH_CALLBACK_BASE_URL when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.CORS_ORIGIN).toBe(baseConfig['AUTH_CALLBACK_BASE_URL']);
  });

  it('keeps an explicit CORS_ORIGIN over the AUTH_CALLBACK_BASE_URL default', () => {
    const config = validate({
      ...baseConfig,
      CORS_ORIGIN: 'https://chat.example.com',
    });
    expect(config.CORS_ORIGIN).toBe('https://chat.example.com');
  });

  it('falls back an empty CORS_ORIGIN to AUTH_CALLBACK_BASE_URL', () => {
    const config = validate({ ...baseConfig, CORS_ORIGIN: '' });
    expect(config.CORS_ORIGIN).toBe(baseConfig['AUTH_CALLBACK_BASE_URL']);
  });

  describe('AUTH_ADDITIONAL_CALLBACK_BASE_URLS', () => {
    it.each([undefined, ''])('leaves it unset for %j', (value) => {
      expect(
        validate({ ...baseConfig, AUTH_ADDITIONAL_CALLBACK_BASE_URLS: value })
          .AUTH_ADDITIONAL_CALLBACK_BASE_URLS,
      ).toBeUndefined();
    });

    it('parses a comma-separated list and strips trailing slashes', () => {
      expect(
        validate({
          ...baseConfig,
          AUTH_ADDITIONAL_CALLBACK_BASE_URLS:
            ' https://chat-proxy.example.net/ , https://chat.example.com/chat ',
        }).AUTH_ADDITIONAL_CALLBACK_BASE_URLS,
      ).toEqual([
        'https://chat-proxy.example.net',
        'https://chat.example.com/chat',
      ]);
    });

    it.each([
      'not a url',
      'chat-proxy.example.net',
      'ftp://chat-proxy.example.net',
      'https://chat-proxy.example.net/?tenant=1',
      'https://chat-proxy.example.net/#home',
    ])('rejects the entry %j', (entry) => {
      expect(() =>
        validate({
          ...baseConfig,
          AUTH_ADDITIONAL_CALLBACK_BASE_URLS: `https://chat.example.com,${entry}`,
        }),
      ).toThrow('AUTH_ADDITIONAL_CALLBACK_BASE_URLS');
    });
  });

  describe('PORT', () => {
    it('defaults PORT to 5000 when unset', () => {
      expect(validate({ ...baseConfig }).PORT).toBe(5000);
    });

    it.each(['', 'abc', '-1', '65536'])(
      'rejects PORT=%j at startup',
      (port) => {
        expect(() => validate({ ...baseConfig, PORT: port })).toThrow(
          'Environment validation failed',
        );
      },
    );
  });

  describe('API_PREFIX', () => {
    it('defaults API_PREFIX to api when unset', () => {
      expect(validate({ ...baseConfig }).API_PREFIX).toBe('api');
    });

    it.each(['api', 'chat/api', 'v-1.api_x~y'])(
      'accepts API_PREFIX=%j',
      (prefix) => {
        expect(validate({ ...baseConfig, API_PREFIX: prefix }).API_PREFIX).toBe(
          prefix,
        );
      },
    );

    it.each(['', '/api', 'api/', 'a//b', '..', 'api/../x', 'api?x=1', 'a b'])(
      'rejects API_PREFIX=%j at startup',
      (prefix) => {
        expect(() => validate({ ...baseConfig, API_PREFIX: prefix })).toThrow(
          'API_PREFIX must be one or more URL-safe path segments',
        );
      },
    );
  });

  it('parses AUTH_COOKIE_SECURE=false as false', () => {
    const config = validate({
      ...baseConfig,
      AUTH_COOKIE_SECURE: 'false',
    });

    expect(config.AUTH_COOKIE_SECURE).toBe(false);
  });

  it('defaults OVERLAY_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.OVERLAY_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('parses OVERLAY_ENABLED=%s as %s', (rawValue, expected) => {
    const config = validate({ ...baseConfig, OVERLAY_ENABLED: rawValue });
    expect(config.OVERLAY_ENABLED).toBe(expected);
  });

  it('treats any non-"false"/"0"/"no" string as OVERLAY_ENABLED=true', () => {
    const config = validate({ ...baseConfig, OVERLAY_ENABLED: 'yes' });
    expect(config.OVERLAY_ENABLED).toBe(true);
  });

  it('defaults RESPONSES_API_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.RESPONSES_API_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['0', false],
    ['no', false],
  ])('parses RESPONSES_API_ENABLED=%s as %s', (rawValue, expected) => {
    const config = validate({ ...baseConfig, RESPONSES_API_ENABLED: rawValue });
    expect(config.RESPONSES_API_ENABLED).toBe(expected);
  });

  it('defaults RESPONSES_BACKGROUND_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.RESPONSES_BACKGROUND_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['0', false],
    ['no', false],
  ])('parses RESPONSES_BACKGROUND_ENABLED=%s as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      RESPONSES_BACKGROUND_ENABLED: rawValue,
    });
    expect(config.RESPONSES_BACKGROUND_ENABLED).toBe(expected);
  });

  it('defaults DEFAULT_DEPLOYMENT_PINNED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.DEFAULT_DEPLOYMENT_PINNED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['0', false],
    ['no', false],
  ])('parses DEFAULT_DEPLOYMENT_PINNED=%s as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      DEFAULT_DEPLOYMENT_PINNED: rawValue,
    });
    expect(config.DEFAULT_DEPLOYMENT_PINNED).toBe(expected);
  });

  it('defaults ORG_UNITS_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.ORG_UNITS_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('parses ORG_UNITS_ENABLED=%s as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      ORG_UNITS_ENABLED: rawValue,
    });
    expect(config.ORG_UNITS_ENABLED).toBe(expected);
  });

  it('defaults SCHEDULED_TASK_BUDGETS_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.SCHEDULED_TASK_BUDGETS_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('parses SCHEDULED_TASK_BUDGETS_ENABLED=%s as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      SCHEDULED_TASK_BUDGETS_ENABLED: rawValue,
    });
    expect(config.SCHEDULED_TASK_BUDGETS_ENABLED).toBe(expected);
  });

  it('defaults ORG_UNIT_EDIT_PUBLISHED_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.ORG_UNIT_EDIT_PUBLISHED_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])(
    'parses ORG_UNIT_EDIT_PUBLISHED_ENABLED=%s as %s',
    (rawValue, expected) => {
      const config = validate({
        ...baseConfig,
        ORG_UNIT_EDIT_PUBLISHED_ENABLED: rawValue,
      });
      expect(config.ORG_UNIT_EDIT_PUBLISHED_ENABLED).toBe(expected);
    },
  );

  it('defaults USAGE_LIMITS_CONTROL_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.USAGE_LIMITS_CONTROL_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('parses USAGE_LIMITS_CONTROL_ENABLED=%s as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      USAGE_LIMITS_CONTROL_ENABLED: rawValue,
    });
    expect(config.USAGE_LIMITS_CONTROL_ENABLED).toBe(expected);
  });

  it('defaults USAGE_LIMITS_WARNING_THRESHOLD_PERCENT to 75 when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.USAGE_LIMITS_WARNING_THRESHOLD_PERCENT).toBe(75);
  });

  it('parses USAGE_LIMITS_WARNING_THRESHOLD_PERCENT=90', () => {
    const config = validate({
      ...baseConfig,
      USAGE_LIMITS_WARNING_THRESHOLD_PERCENT: '90',
    });
    expect(config.USAGE_LIMITS_WARNING_THRESHOLD_PERCENT).toBe(90);
  });

  it.each(['0', '100', 'abc', '80.5'])(
    'rejects USAGE_LIMITS_WARNING_THRESHOLD_PERCENT=%s at startup',
    (rawValue) => {
      expect(() =>
        validate({
          ...baseConfig,
          USAGE_LIMITS_WARNING_THRESHOLD_PERCENT: rawValue,
        }),
      ).toThrow(/USAGE_LIMITS_WARNING_THRESHOLD_PERCENT/);
    },
  );

  it('defaults SPENDING_LIMITS_MODE to off when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.SPENDING_LIMITS_MODE).toBe('off');
  });

  it.each(['off', 'shadow', 'enforce'])(
    'accepts SPENDING_LIMITS_MODE=%s',
    (rawValue) => {
      const config = validate({
        ...baseConfig,
        SPENDING_LIMITS_MODE: rawValue,
      });
      expect(config.SPENDING_LIMITS_MODE).toBe(rawValue);
    },
  );

  it.each(['ENFORCE ', 'on', 'true'])(
    'rejects SPENDING_LIMITS_MODE=%s at startup',
    (rawValue) => {
      expect(() =>
        validate({ ...baseConfig, SPENDING_LIMITS_MODE: rawValue }),
      ).toThrow(/SPENDING_LIMITS_MODE/);
    },
  );

  it('defaults ALLOW_VISUALIZER_SEND_MESSAGES to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.ALLOW_VISUALIZER_SEND_MESSAGES).toBe(false);
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['yes', true],
    [' true ', true],
    ['false', false],
    ['false ', false],
    ['0', false],
    ['no', false],
    ['off', false],
    ['disabled', false],
    ['', false],
  ])('parses ALLOW_VISUALIZER_SEND_MESSAGES=%j as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      ALLOW_VISUALIZER_SEND_MESSAGES: rawValue,
    });
    expect(config.ALLOW_VISUALIZER_SEND_MESSAGES).toBe(expected);
  });

  it('defaults INLINE_HTML_WIDGETS_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.INLINE_HTML_WIDGETS_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['yes', true],
    ['YES', true],
    [' true ', true],
    [' Yes ', true],
    ['false', false],
    ['0', false],
    ['no', false],
    ['maybe', false],
    ['on', false],
    ['enabled', false],
    ['', false],
  ])('parses INLINE_HTML_WIDGETS_ENABLED=%j as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      INLINE_HTML_WIDGETS_ENABLED: rawValue,
    });
    expect(config.INLINE_HTML_WIDGETS_ENABLED).toBe(expected);
  });

  it('defaults CSP_ALLOW_STYLE_ATTRIBUTES to false when unset', () => {
    expect(validate({ ...baseConfig }).CSP_ALLOW_STYLE_ATTRIBUTES).toBe(false);
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['yes', true],
    [' true ', true],
    ['false', false],
    ['false ', false],
    ['false\r', false],
    ['0', false],
    ['no', false],
    ['off', false],
    ['disabled', false],
    ['', false],
  ])('parses CSP_ALLOW_STYLE_ATTRIBUTES=%j as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      CSP_ALLOW_STYLE_ATTRIBUTES: rawValue,
    });
    expect(config.CSP_ALLOW_STYLE_ATTRIBUTES).toBe(expected);
  });

  it.each(['', 'false', 'False\r', false])(
    'accepts the retired CSP_IMG_SRC_ALLOW_HTTPS=%j without enabling external images',
    (rawValue) => {
      const config = validate({
        ...baseConfig,
        CSP_IMG_SRC_ALLOW_HTTPS: rawValue,
      });
      expect(config.CONTENT_IMAGE_ALLOWED_ORIGINS).toEqual([]);
      expect(config.UI_IMAGE_ALLOWED_ORIGINS).toEqual([]);
    },
  );

  it.each(['true', ' TRUE ', true, '0', 'no', 'off'])(
    'rejects CSP_IMG_SRC_ALLOW_HTTPS=%j at boot with migration instructions',
    (rawValue) => {
      expect(() =>
        validate({ ...baseConfig, CSP_IMG_SRC_ALLOW_HTTPS: rawValue }),
      ).toThrow(
        /CSP_IMG_SRC_ALLOW_HTTPS.*CONTENT_IMAGE_ALLOWED_ORIGINS.*UI_IMAGE_ALLOWED_ORIGINS/,
      );
    },
  );

  it('defaults OVERLAY_SANDBOX_ENABLED to false when unset', () => {
    const config = validate({ ...baseConfig });
    expect(config.OVERLAY_SANDBOX_ENABLED).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('parses OVERLAY_SANDBOX_ENABLED=%s as %s', (rawValue, expected) => {
    const config = validate({
      ...baseConfig,
      OVERLAY_SANDBOX_ENABLED: rawValue,
    });
    expect(config.OVERLAY_SANDBOX_ENABLED).toBe(expected);
  });

  describe.each([
    'SCHEDULED_TASKS_ENABLED',
    'PROJECTS_ENABLED',
    'LIVE_CHAT_INTERACTION_ENABLED',
    'LLM_CONVERSATION_NAMING_ENABLED',
  ] as const)('%s', (key) => {
    it('defaults to false when unset', () => {
      const config = validate({ ...baseConfig });
      expect(config[key]).toBe(false);
    });

    it.each([
      ['true', true],
      ['false', false],
      ['0', false],
      ['no', false],
    ])('parses %s as %s', (rawValue, expected) => {
      const config = validate({ ...baseConfig, [key]: rawValue });
      expect(config[key]).toBe(expected);
    });
  });

  it('parses publication filter sources up to 200 characters', () => {
    const source = 'a'.repeat(200);
    const config = validate({
      ...baseConfig,
      PUBLICATION_FILTER_SOURCES: `${source}, role`,
    });

    expect(config.PUBLICATION_FILTER_SOURCES).toEqual([source, 'role']);
  });

  it('fails fast when a publication filter source exceeds 200 characters', () => {
    expect(() =>
      validate({
        ...baseConfig,
        PUBLICATION_FILTER_SOURCES: 'a'.repeat(201),
      }),
    ).toThrow(/Environment validation failed/);
  });

  describe('content locales', () => {
    it('accepts a comma-separated list of BCP-47 tags', () => {
      expect(
        validate({
          ...baseConfig,
          ADDITIONAL_CONTENT_LOCALES: 'de, ar,pt-BR,zh-Hant',
        }).ADDITIONAL_CONTENT_LOCALES,
      ).toEqual(['de', 'ar', 'pt-BR', 'zh-Hant']);
    });

    it('leaves both variables undefined when absent', () => {
      const config = validate({ ...baseConfig });

      expect(config.ADDITIONAL_CONTENT_LOCALES).toBeUndefined();
      expect(config.AVAILABLE_LOCALES).toBeUndefined();
    });

    it('resolves a present but empty value to an empty list', () => {
      expect(
        validate({ ...baseConfig, ADDITIONAL_CONTENT_LOCALES: '' })
          .ADDITIONAL_CONTENT_LOCALES,
      ).toEqual([]);
    });

    it.each(['de,not a tag', 'e$', `de,${'a'.repeat(36)}`, 'de,en-'])(
      'rejects ADDITIONAL_CONTENT_LOCALES=%j at startup',
      (value) => {
        expect(() =>
          validate({ ...baseConfig, ADDITIONAL_CONTENT_LOCALES: value }),
        ).toThrow(/ADDITIONAL_CONTENT_LOCALES/);
      },
    );

    it('strips 0.x brackets and quotes from AVAILABLE_LOCALES', () => {
      expect(
        validate({ ...baseConfig, AVAILABLE_LOCALES: '["ar","en"]' })
          .AVAILABLE_LOCALES,
      ).toEqual(['ar', 'en']);
    });

    it('rejects a malformed AVAILABLE_LOCALES entry at startup', () => {
      expect(() =>
        validate({ ...baseConfig, AVAILABLE_LOCALES: 'en,e$' }),
      ).toThrow(/AVAILABLE_LOCALES/);
    });
  });

  describe('header bearer-token auth env vars', () => {
    it('defaults AUTH_HEADER_TOKEN_ENABLED to false when unset', () => {
      const config = validate({ ...baseConfig });
      expect(config.AUTH_HEADER_TOKEN_ENABLED).toBe(false);
    });

    it.each([
      ['true', true],
      ['false', false],
    ])('parses AUTH_HEADER_TOKEN_ENABLED=%s as %s', (rawValue, expected) => {
      const config = validate({
        ...baseConfig,
        AUTH_HEADER_TOKEN_ENABLED: rawValue,
      });
      expect(config.AUTH_HEADER_TOKEN_ENABLED).toBe(expected);
    });

    it('leaves AUTH_HEADER_TOKEN_ALLOWED_ISSUERS undefined when unset', () => {
      const config = validate({ ...baseConfig });
      expect(config.AUTH_HEADER_TOKEN_ALLOWED_ISSUERS).toBeUndefined();
    });

    it('parses a comma-separated AUTH_HEADER_TOKEN_ALLOWED_ISSUERS list', () => {
      const config = validate({
        ...baseConfig,
        AUTH_HEADER_TOKEN_ALLOWED_ISSUERS:
          'https://accounts.google.com, https://issuer.example.com',
      });
      expect(config.AUTH_HEADER_TOKEN_ALLOWED_ISSUERS).toEqual([
        'https://accounts.google.com',
        'https://issuer.example.com',
      ]);
    });

    it('defaults AUTH_HEADER_TOKEN_CLOCK_TOLERANCE_SECONDS to 30 when unset', () => {
      const config = validate({ ...baseConfig });
      expect(config.AUTH_HEADER_TOKEN_CLOCK_TOLERANCE_SECONDS).toBe(30);
    });

    it('defaults AUTH_HEADER_TOKEN_JWKS_CACHE_TTL_SECONDS to 600 when unset', () => {
      const config = validate({ ...baseConfig });
      expect(config.AUTH_HEADER_TOKEN_JWKS_CACHE_TTL_SECONDS).toBe(600);
    });

    it('defaults AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS to 60 when unset', () => {
      const config = validate({ ...baseConfig });
      expect(config.AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS).toBe(60);
    });

    it('fails fast when AUTH_HEADER_TOKEN_CLOCK_TOLERANCE_SECONDS is not numeric', () => {
      expect(() =>
        validate({
          ...baseConfig,
          AUTH_HEADER_TOKEN_CLOCK_TOLERANCE_SECONDS: 'not-a-number',
        }),
      ).toThrow(/Environment validation failed/);
    });
  });
  describe('project context limits', () => {
    it('defaults to 5 MiB per file, 63 MiB in total and csv, pdf, xlsx', () => {
      const config = validate({ ...baseConfig });

      expect(config.PROJECT_CONTEXT_FILE_MAX_BYTES).toBe(5_242_880);
      expect(config.PROJECT_CONTEXT_TOTAL_MAX_BYTES).toBe(66_060_288);
      expect(config.PROJECT_CONTEXT_ALLOWED_EXTENSIONS).toEqual([
        'csv',
        'pdf',
        'xlsx',
      ]);
    });

    it('normalizes a custom extension list', () => {
      const config = validate({
        ...baseConfig,
        PROJECT_CONTEXT_ALLOWED_EXTENSIONS: ' csv, PDF ,.md,, ',
      });

      expect(config.PROJECT_CONTEXT_ALLOWED_EXTENSIONS).toEqual([
        'csv',
        'pdf',
        'md',
      ]);
    });

    it('falls back to the default extensions for an empty value', () => {
      expect(
        validate({ ...baseConfig, PROJECT_CONTEXT_ALLOWED_EXTENSIONS: '' })
          .PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
      ).toEqual(['csv', 'pdf', 'xlsx']);
    });

    it('fails fast at boot when an extension entry is unsafe', () => {
      expect(() =>
        validate({
          ...baseConfig,
          PROJECT_CONTEXT_ALLOWED_EXTENSIONS: 'csv,../exe',
        }),
      ).toThrow(/PROJECT_CONTEXT_ALLOWED_EXTENSIONS/);
    });

    it('defaults project instructions to 32000 and supports up to 100000', () => {
      expect(validate(baseConfig).PROJECT_INSTRUCTIONS_MAX_LENGTH).toBe(32000);
      expect(
        validate({ ...baseConfig, PROJECT_INSTRUCTIONS_MAX_LENGTH: '100000' })
          .PROJECT_INSTRUCTIONS_MAX_LENGTH,
      ).toBe(100000);
      expect(() =>
        validate({ ...baseConfig, PROJECT_INSTRUCTIONS_MAX_LENGTH: '100001' }),
      ).toThrow('PROJECT_INSTRUCTIONS_MAX_LENGTH');
    });

    it.each([
      'PROJECT_CONTEXT_MAX_FILES',
      'PROJECT_ARCHIVE_READ_MAX_BYTES',
      'PROJECT_INSTRUCTIONS_MAX_LENGTH',
    ])('rejects invalid %s at startup', (key) => {
      for (const value of ['0', '-1', '1.5', 'invalid']) {
        expect(() => validate({ ...baseConfig, [key]: value })).toThrow(key);
      }
    });

    it('accepts custom byte limits', () => {
      const config = validate({
        ...baseConfig,
        PROJECT_CONTEXT_FILE_MAX_BYTES: '2097152',
        PROJECT_CONTEXT_TOTAL_MAX_BYTES: '4194304',
      });

      expect(config.PROJECT_CONTEXT_FILE_MAX_BYTES).toBe(2_097_152);
      expect(config.PROJECT_CONTEXT_TOTAL_MAX_BYTES).toBe(4_194_304);
    });

    it('fails fast at boot when the total limit is below the per-file limit', () => {
      expect(() =>
        validate({
          ...baseConfig,
          PROJECT_CONTEXT_FILE_MAX_BYTES: '2097152',
          PROJECT_CONTEXT_TOTAL_MAX_BYTES: '1048576',
        }),
      ).toThrow(/PROJECT_CONTEXT_TOTAL_MAX_BYTES/);
    });

    it('accepts a total limit at the project read limit minus the manifest limit', () => {
      expect(
        validate({
          ...baseConfig,
          PROJECT_CONTEXT_TOTAL_MAX_BYTES: '66060288',
        }).PROJECT_CONTEXT_TOTAL_MAX_BYTES,
      ).toBe(66_060_288);
    });

    it('fails fast at boot when the total limit leaves no room in the project read limit', () => {
      expect(() =>
        validate({
          ...baseConfig,
          PROJECT_CONTEXT_TOTAL_MAX_BYTES: '66060289',
        }),
      ).toThrow(/PROJECT_CONTEXT_TOTAL_MAX_BYTES must be at most 66060288/);
    });

    it('fails fast at boot when a byte limit is not positive', () => {
      expect(() =>
        validate({ ...baseConfig, PROJECT_CONTEXT_FILE_MAX_BYTES: '0' }),
      ).toThrow();
    });
  });

  describe('GENERATION_PREPARATION_TIMEOUT_MS', () => {
    it('defaults to 30 seconds when unset', () => {
      expect(
        validate({ ...baseConfig }).GENERATION_PREPARATION_TIMEOUT_MS,
      ).toBe(30_000);
    });

    it('parses a configured value', () => {
      expect(
        validate({ ...baseConfig, GENERATION_PREPARATION_TIMEOUT_MS: '45000' })
          .GENERATION_PREPARATION_TIMEOUT_MS,
      ).toBe(45_000);
    });

    it('fails fast at boot when the value is below 1000', () => {
      expect(() =>
        validate({ ...baseConfig, GENERATION_PREPARATION_TIMEOUT_MS: '999' }),
      ).toThrow(/GENERATION_PREPARATION_TIMEOUT_MS/);
    });
  });
});

describe('validate through ConfigModule.forRoot', () => {
  const REQUIRED_KEYS = [
    'DIAL_CORE_URL',
    'AUTH_SESSION_SECRET',
    'AUTH_CALLBACK_BASE_URL',
  ];
  let directory: string;
  let processEnvBefore: NodeJS.ProcessEnv;

  const writeEnvFile = (config: Record<string, unknown>): string => {
    const envFile = join(directory, '.env');
    writeFileSync(
      envFile,
      Object.entries(config)
        .map(([name, value]) => `${name}=${String(value)}`)
        .join('\n'),
    );
    return envFile;
  };

  const compileWith = (envFile: string) =>
    Test.createTestingModule({
      imports: [ConfigModule.forRoot({ envFilePath: [envFile], validate })],
    }).compile();

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'chat-api-config-module-'));
    /* ConfigModule copies validated values into process.env; restore it. */
    processEnvBefore = { ...process.env };
    /* The shell must not supply the variables these tests leave out. */
    for (const key of REQUIRED_KEYS) {
      vi.stubEnv(key, undefined);
    }
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    for (const name of Object.keys(process.env)) {
      if (!(name in processEnvBefore)) {
        delete process.env[name];
      }
    }
    Object.assign(process.env, processEnvBefore);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(directory, { recursive: true, force: true });
  });

  it('compiles the module when every required variable is present', async () => {
    const moduleRef = await compileWith(writeEnvFile(baseConfig));

    expect(moduleRef.get(ConfigService).get('DIAL_CORE_URL')).toBe(
      baseConfig['DIAL_CORE_URL'],
    );
    await moduleRef.close();
  });

  it.each(REQUIRED_KEYS)(
    'fails module compilation when the required %s is missing',
    async (key) => {
      const config = { ...baseConfig };
      delete config[key];

      await expect(compileWith(writeEnvFile(config))).rejects.toThrow(
        /Environment validation failed/,
      );
    },
  );
});
