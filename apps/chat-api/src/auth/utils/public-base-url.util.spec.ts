import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  buildAuthRedirectUri,
  findPublicBaseUrl,
  listAllowedOrigins,
  listPublicBaseUrls,
  parseOrigin,
  readPublicBaseUrls,
  resolvePostLogoutRedirectUri,
} from './public-base-url.util';

const PRIMARY = 'https://chat.internal.example.com';
const PROXY = 'https://chat-proxy.example.net';

describe('parseOrigin', () => {
  it.each([
    ['https://chat.example.com/path?x=1', 'https://chat.example.com'],
    ['http://localhost:5000', 'http://localhost:5000'],
  ])('returns the origin of %s', (value, expected) => {
    expect(parseOrigin(value)).toBe(expected);
  });

  it.each([undefined, '', '*', 'not a url'])(
    'returns undefined for %j',
    (value) => {
      expect(parseOrigin(value)).toBeUndefined();
    },
  );
});

describe('listAllowedOrigins', () => {
  const PUBLIC = 'http://localhost:5000';
  const PROXY = 'https://chat-proxy.example.net';
  const APP = 'http://localhost:4207';

  it('lists the CORS_ORIGIN entries first, then the public base URL origins, once each', () => {
    expect(
      listAllowedOrigins(
        [PUBLIC, `${PROXY}/chat`, `${PUBLIC}/other`],
        `${APP}, https://second.example.com/app, ${PUBLIC}`,
      ),
    ).toEqual([APP, 'https://second.example.com', PUBLIC, PROXY]);
  });

  it('skips empty, * and unparseable entries', () => {
    expect(
      listAllowedOrigins([PUBLIC, 'not a url'], `*, , not a url, ${APP}`),
    ).toEqual([APP, PUBLIC]);
  });

  it('lists only the public base URL origins when CORS_ORIGIN is unset', () => {
    expect(listAllowedOrigins([PUBLIC], undefined)).toEqual([PUBLIC]);
  });
});

describe('listPublicBaseUrls', () => {
  it('lists the primary base URL first', () => {
    expect(listPublicBaseUrls(PRIMARY, [PROXY])).toEqual([PRIMARY, PROXY]);
  });

  it('lists only the primary base URL when there are no additional ones', () => {
    expect(listPublicBaseUrls(PRIMARY, undefined)).toEqual([PRIMARY]);
  });

  it('drops an additional entry that repeats the primary base URL', () => {
    expect(listPublicBaseUrls(PRIMARY, [PRIMARY, PROXY])).toEqual([
      PRIMARY,
      PROXY,
    ]);
  });
});

describe('readPublicBaseUrls', () => {
  const configWith = (values: Partial<EnvironmentVariables>) =>
    ({
      get: (key: keyof EnvironmentVariables) => values[key],
    }) as unknown as ConfigService<EnvironmentVariables, true>;

  it('reads only AUTH_CALLBACK_BASE_URL when no additional base URLs are configured', () => {
    expect(
      readPublicBaseUrls(configWith({ AUTH_CALLBACK_BASE_URL: PRIMARY })),
    ).toEqual([PRIMARY]);
  });

  it('reads AUTH_CALLBACK_BASE_URL first, followed by AUTH_ADDITIONAL_CALLBACK_BASE_URLS', () => {
    expect(
      readPublicBaseUrls(
        configWith({
          AUTH_CALLBACK_BASE_URL: PRIMARY,
          AUTH_ADDITIONAL_CALLBACK_BASE_URLS: [PROXY],
        }),
      ),
    ).toEqual([PRIMARY, PROXY]);
  });
});

describe('findPublicBaseUrl', () => {
  it('returns the base URL with the matching origin', () => {
    expect(
      findPublicBaseUrl(
        [PRIMARY, `${PROXY}/chat`],
        'https://chat-proxy.example.net',
      ),
    ).toBe(`${PROXY}/chat`);
  });

  it('returns undefined for an origin that is not a public base URL', () => {
    expect(
      findPublicBaseUrl([PRIMARY, PROXY], 'https://evil.example.com'),
    ).toBeUndefined();
  });

  it('returns undefined when there is no origin', () => {
    expect(findPublicBaseUrl([PRIMARY, PROXY], undefined)).toBeUndefined();
  });
});

describe('buildAuthRedirectUri', () => {
  it('appends the provider callback path to the base URL', () => {
    expect(buildAuthRedirectUri(PROXY, 'azure-ad')).toBe(
      `${PROXY}/api/v1/auth/callback/azure-ad`,
    );
  });
});

describe('resolvePostLogoutRedirectUri', () => {
  it('keeps the configured URI when the browser is on the primary base URL', () => {
    expect(resolvePostLogoutRedirectUri(PRIMARY, PRIMARY, PRIMARY)).toBe(
      PRIMARY,
    );
  });

  it('keeps the configured URI when the request origin is not a public base URL', () => {
    expect(resolvePostLogoutRedirectUri(PRIMARY, PRIMARY, undefined)).toBe(
      PRIMARY,
    );
  });

  it('moves the default post-logout redirect onto the browser base URL', () => {
    expect(resolvePostLogoutRedirectUri(PRIMARY, PRIMARY, PROXY)).toBe(PROXY);
  });

  it('keeps the path of a post-logout page under the primary base URL', () => {
    expect(
      resolvePostLogoutRedirectUri(`${PRIMARY}/signed-out?x=1`, PRIMARY, PROXY),
    ).toBe(`${PROXY}/signed-out?x=1`);
  });

  it('keeps a post-logout redirect that points outside the primary base URL', () => {
    const configured = 'https://accounts.example.com/signed-out';
    expect(resolvePostLogoutRedirectUri(configured, PRIMARY, PROXY)).toBe(
      configured,
    );
  });

  it('does not treat a longer host that starts with the primary base URL as under it', () => {
    const configured = `${PRIMARY}.evil.example.com/signed-out`;
    expect(resolvePostLogoutRedirectUri(configured, PRIMARY, PROXY)).toBe(
      configured,
    );
  });
});
