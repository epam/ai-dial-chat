import type {
  DialToolsetDto,
  GetExternalServiceResponseDto,
} from '@epam/ai-dial-chat-api-client';
import {
  ExternalServiceAuthStatus,
  type ExternalServiceAuthType,
  ExternalServiceCredentialsLevel,
} from '../external-services/useExternalServiceLogin';
import { toToolsetOAuthSettings } from '../oauth/authorize-url';
import {
  getToolsetFallbackName,
  resolveToolsetCredentialsLevel,
} from '../oauth/toolset-id';
import {
  type PendingSigninEvent,
  PendingSigninEventKind,
} from '../shared/client-channel';
import {
  buildExternalServiceScopeId,
  getExternalServiceFallbackName,
} from '../shared/external-services';
import { resolveLocalizedText } from '../shared/locale';
import type { SigninRowInfo } from './models';

/** Brand names for identity-provider domains whose name the domain does not spell. */
const OAUTH_PROVIDER_NAMES: Record<string, string> = {
  'microsoftonline.com': 'Microsoft',
  'microsoftonline.us': 'Microsoft',
  'microsoft.com': 'Microsoft',
  'live.com': 'Microsoft',
  'github.com': 'GitHub',
  'auth0.com': 'Auth0',
};

/* Second-level labels that country-code registries sell under, as in `example.co.uk`. */
const GENERIC_SECOND_LEVEL_LABELS: ReadonlySet<string> = new Set([
  'ac',
  'co',
  'com',
  'edu',
  'gov',
  'net',
  'or',
  'org',
]);

/**
 * Returns a display name for the identity provider behind an OAuth
 * authorization endpoint: a known brand, else the capitalized domain name
 * (`mcp.notion.com` and `login.notion.co.uk` give `Notion`), or the bare host
 * for a single-label host, a bare public suffix or an IP address; `undefined`
 * when the URL is missing or invalid.
 */
export const resolveOAuthProviderName = (
  authorizationEndpoint: string | undefined,
): string | undefined => {
  if (!authorizationEndpoint) return undefined;
  let hostname: string;
  try {
    hostname = new URL(authorizationEndpoint).hostname;
  } catch {
    return undefined;
  }
  const labels = hostname.split('.').filter(Boolean);
  if (labels.length < 2 || /^\d+$/.test(labels[labels.length - 1])) {
    return hostname || undefined;
  }
  const isCountryCodeSuffix =
    labels[labels.length - 1].length === 2 &&
    GENERIC_SECOND_LEVEL_LABELS.has(labels[labels.length - 2]);
  const domainLength = isCountryCodeSuffix ? 3 : 2;
  if (labels.length < domainLength) return hostname;
  const domain = labels.slice(-domainLength).join('.');
  const known = OAUTH_PROVIDER_NAMES[domain];
  if (known) return known;
  const name = labels[labels.length - domainLength];
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** Returns the key of a pending event's underlying resource: the toolset id, or the external-service scope id. */
export const getSigninEventResourceKey = (event: PendingSigninEvent): string =>
  event.kind === PendingSigninEventKind.Toolset
    ? event.toolsetId
    : buildExternalServiceScopeId(event.appId, event.serviceName);

/** Returns the row metadata for a toolset, falling back to a name derived from its id while `toolset` is unknown. */
export const resolveToolsetSigninRowInfo = (
  toolsetId: string,
  toolset: DialToolsetDto | undefined,
  activeLocale: string,
  primaryLocale: string,
): SigninRowInfo => ({
  displayName:
    resolveLocalizedText(toolset?.displayName, activeLocale, primaryLocale) ||
    getToolsetFallbackName(toolsetId),
  displayVersion: toolset?.displayVersion,
  iconUrl: toolset?.iconUrl,
  oauthProviderName: resolveOAuthProviderName(
    toolset?.authSettings?.authorizationEndpoint,
  ),
  authenticationType: toolset?.authSettings?.authenticationType as
    ExternalServiceAuthType | undefined,
  credentialsLevel: resolveToolsetCredentialsLevel(toolsetId),
  oauthSettings: toToolsetOAuthSettings(toolset?.authSettings),
});

/** Returns the row metadata for an application's external service, falling back to its decoded name while `service` is unknown. */
export const resolveExternalServiceSigninRowInfo = (
  serviceName: string,
  service: GetExternalServiceResponseDto | undefined,
): SigninRowInfo => ({
  displayName:
    service?.displayName || getExternalServiceFallbackName(serviceName),
  oauthProviderName: resolveOAuthProviderName(service?.authorizationEndpoint),
  authenticationType: service?.authenticationType as
    ExternalServiceAuthType | undefined,
  /*
   * Best-effort default per `openspec/changes/archive/2026-07-30-interactive-external-service-login-chat/design.md` Open Question 2 — Core does not yet
   * document how a *pushed* event determines credentials level; USER
   * unless the service is only signed out at GLOBAL level.
   */
  credentialsLevel:
    service?.globalAuthStatus != null &&
    service.globalAuthStatus !== ExternalServiceAuthStatus.SignedIn &&
    service.userLevelAuthStatus == null
      ? ExternalServiceCredentialsLevel.Global
      : ExternalServiceCredentialsLevel.User,
  oauthSettings: toToolsetOAuthSettings(service),
});
