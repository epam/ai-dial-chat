/*
 * The DIAL_API_KEY anonymous mode serves requests with (see AnonymousStrategy).
 * It travels as the anonymous user's `at`, through every service that forwards
 * `user.at` to DIAL Core, so the header helper is the one place that has to
 * tell it apart from an OIDC access token: DIAL Core reads an API key from
 * `Api-Key`, never from `Authorization`.
 */
let anonymousApiKey: string | undefined;

export const registerAnonymousApiKey = (apiKey: string | undefined): void => {
  anonymousApiKey = apiKey || undefined;
};

export const getBearerAuthHeaders = (
  token: string,
): { Authorization: string } | { 'Api-Key': string } =>
  anonymousApiKey !== undefined && token === anonymousApiKey
    ? { 'Api-Key': token }
    : { Authorization: `Bearer ${token}` };

export const getApiKeyAuthHeaders = (
  apiKey: string,
): { 'Api-Key': string } => ({
  'Api-Key': apiKey,
});
