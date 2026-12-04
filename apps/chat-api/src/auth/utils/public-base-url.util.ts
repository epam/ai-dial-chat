import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/environment.config';

/*
 * Public base URLs are the URLs a browser reaches this deployment on, each
 * serving both the SPA and the API. `AUTH_CALLBACK_BASE_URL` is the primary
 * one; `AUTH_ADDITIONAL_CALLBACK_BASE_URLS` lists the others — for example a
 * Microsoft Entra application proxy external URL in front of the same
 * deployment. Auth cookies are host-only (`__Host-`), so the OIDC redirect
 * URI, the CSRF origin check and the post-logout redirect must follow the
 * base URL the browser is actually on.
 */

const AUTH_CALLBACK_PATH = '/api/v1/auth/callback';

/** Returns the origin of `value`, or `undefined` when it is empty, `*` or not a URL. */
export const parseOrigin = (value?: string): string | undefined => {
  if (!value || value === '*') {
    return undefined;
  }

  try {
    return new URL(value).origin;
  } catch {
    return undefined;
  }
};

/**
 * The auth origin allowlist: the `CORS_ORIGIN` entries first, then the
 * origins of the public base URLs, without duplicates. Empty, `*` and
 * unparseable entries are skipped. Both the login `callbackUrl` check and the
 * logout CSRF origin check use it.
 */
export const listAllowedOrigins = (
  publicBaseUrls: readonly string[],
  corsOrigin: string | undefined,
): string[] => {
  const origins = new Set<string>();
  for (const candidate of [
    ...(corsOrigin ?? '').split(',').map((entry) => entry.trim()),
    ...publicBaseUrls,
  ]) {
    const origin = parseOrigin(candidate);
    if (origin) {
      origins.add(origin);
    }
  }
  return Array.from(origins);
};

/** Lists the primary base URL first, followed by the additional ones. */
export const listPublicBaseUrls = (
  primaryBaseUrl: string,
  additionalBaseUrls: readonly string[] | undefined,
): string[] => [
  primaryBaseUrl,
  ...(additionalBaseUrls ?? []).filter((baseUrl) => baseUrl !== primaryBaseUrl),
];

/** `AUTH_CALLBACK_BASE_URL` first, then `AUTH_ADDITIONAL_CALLBACK_BASE_URLS`. */
export const readPublicBaseUrls = (
  config: ConfigService<EnvironmentVariables, true>,
): string[] =>
  listPublicBaseUrls(
    config.get('AUTH_CALLBACK_BASE_URL', { infer: true }),
    config.get('AUTH_ADDITIONAL_CALLBACK_BASE_URLS', { infer: true }),
  );

/** Returns the first base URL whose origin is `origin`. */
export const findPublicBaseUrl = (
  baseUrls: readonly string[],
  origin: string | undefined,
): string | undefined =>
  origin == null
    ? undefined
    : baseUrls.find((baseUrl) => parseOrigin(baseUrl) === origin);

/** Builds the OIDC redirect URI registered with the IdP for `baseUrl`. */
export const buildAuthRedirectUri = (
  baseUrl: string,
  providerId: string,
): string => `${baseUrl}${AUTH_CALLBACK_PATH}/${providerId}`;

/**
 * Moves the configured post-logout redirect onto the base URL the browser
 * logged out from. Only a redirect on the primary base URL moves — the
 * default, and any page under it; one pointing elsewhere stays as configured.
 */
export const resolvePostLogoutRedirectUri = (
  configuredUri: string,
  primaryBaseUrl: string,
  requestBaseUrl: string | undefined,
): string => {
  if (requestBaseUrl == null || requestBaseUrl === primaryBaseUrl) {
    return configuredUri;
  }
  if (configuredUri === primaryBaseUrl) {
    return requestBaseUrl;
  }

  const primaryPrefix = primaryBaseUrl.endsWith('/')
    ? primaryBaseUrl
    : `${primaryBaseUrl}/`;
  if (!configuredUri.startsWith(primaryPrefix)) {
    return configuredUri;
  }

  const requestPrefix = requestBaseUrl.endsWith('/')
    ? requestBaseUrl
    : `${requestBaseUrl}/`;
  return `${requestPrefix}${configuredUri.slice(primaryPrefix.length)}`;
};
