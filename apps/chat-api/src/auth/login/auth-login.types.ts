/** The request facts `AuthLoginService.startLogin` decides on. */
export interface AuthLoginRequest {
  /** The provider id from the route, already checked by `ProviderIdParamDto`. */
  providerId: string;
  /** Where the SPA wants to land after login; validated before it is recorded. */
  callbackUrl?: string;
}

/** What `AuthController` turns into the transaction cookie and the redirect. */
export interface AuthLoginResult {
  /** The identity provider's authorization URL to redirect the browser to. */
  authorizationUrl: string;
  /** The sealed login transaction, the value of the transaction cookie. */
  transactionToken: string;
  /** The transaction cookie's `maxAge`, in milliseconds as `res.cookie` expects. */
  transactionCookieMaxAge: number;
}
