declare const httpResponseBrand: unique symbol;

/**
 * An opaque handle on the HTTP response of the running adapter. Domain code
 * receives it from `@Res()` and hands it to the response operations exported
 * from `http/index.ts`; it never touches a member of it, so no adapter's
 * response API is locked in.
 */
export interface HttpResponse {
  readonly [httpResponseBrand]: true;
}

/** Cookie attributes chat-api sets. Structurally compatible with Express's and Fastify's cookie options. */
export interface CookieOptions {
  domain?: string;
  expires?: Date;
  httpOnly?: boolean;
  maxAge?: number;
  path?: string;
  priority?: 'low' | 'medium' | 'high';
  sameSite?: boolean | 'lax' | 'strict' | 'none';
  secure?: boolean;
  partitioned?: boolean;
}

/** A value `setResponseHeader` accepts, as in `res.setHeader`. */
export type HttpHeaderValue = string | number | readonly string[];
