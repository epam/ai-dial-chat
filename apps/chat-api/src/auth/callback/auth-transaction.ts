/**
 * The OIDC login transaction `GET /auth/login/:providerId` encrypts into the
 * transaction cookie (as the `at` field of a short-lived session payload) and
 * `AuthCallbackService` reads back on the callback.
 */
export interface AuthTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  providerId: string;
  callbackUrl: string;
  /** A transaction that recorded none started on `AUTH_CALLBACK_BASE_URL`. */
  redirectUri?: string;
}
