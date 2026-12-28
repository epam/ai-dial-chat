import type { IncomingHttpHeaders } from 'node:http';
import type { AuthSource } from '../auth/auth-source.enum';
import type { SessionUser } from '../auth/session/session.types';

/**
 * The request fields chat-api reads outside the HTTP edge. All six exist
 * under the same names on Express's `Request` and on a `FastifyRequest` with
 * `@fastify/cookie`, so a handler, guard or strategy typed over this
 * interface compiles against either adapter.
 *
 * Anything else Express adds (parsed body, query, route params, `req.path`,
 * `req.is`) is parser- or router-specific and is read through the accessor
 * functions exported from `http/index.ts`.
 */
export interface HttpRequest {
  readonly headers: IncomingHttpHeaders;
  readonly method: string;
  readonly url: string;
  readonly cookies?: Readonly<Record<string, string | undefined>>;
  user?: SessionUser;
  authSource?: AuthSource;
}
