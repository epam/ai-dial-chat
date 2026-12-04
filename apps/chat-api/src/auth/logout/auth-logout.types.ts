import type { IncomingHttpHeaders } from 'http';

/** What `AuthController` must answer a cookie or header logout with. */
export enum AuthLogoutOutcome {
  /** A header-authenticated caller: a plain `200`, no cookie and no redirect. */
  HeaderNoop = 'header_noop',
  /** A browser caller whose session cookie was cleared: a `302` to `redirectUrl`. */
  Redirect = 'redirect',
}

/** The request facts `AuthLogoutService.logout` decides on. */
export interface AuthLogoutRequest {
  /** The request headers; `authorization`, `origin` and `referer` are read. */
  headers: IncomingHttpHeaders;
  /** The session cookie value, if the request carries one. */
  sessionToken: string | undefined;
}

/** The result of `AuthLogoutService.logout`. */
export type AuthLogoutResponse =
  | { outcome: AuthLogoutOutcome.HeaderNoop }
  | { outcome: AuthLogoutOutcome.Redirect; redirectUrl: string };
