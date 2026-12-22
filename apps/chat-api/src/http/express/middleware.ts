import type { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { clearLegacyCookies } from '../../auth/cookies/cookie-options';
import type { EnvironmentVariables } from '../../config/environment.config';
import { toHttpRequest, toHttpResponse } from './express-bridge';

/*
 * Named Express middleware factories mounted by `bootstrap.ts`. They are the
 * edge half of helpers that are typed over the seam (`HttpRequest`,
 * `HttpResponse`), so the bridge is used here and only here.
 */

/**
 * Expires cookies of a previously deployed auth stack
 * (`AUTH_LEGACY_COOKIE_NAMES`) before any handler runs. Register it after
 * `cookieParser()`, which fills `req.cookies`.
 */
export const createLegacyCookieMiddleware =
  (config: ConfigService<EnvironmentVariables, true>) =>
  (req: Request, res: Response, next: NextFunction): void => {
    clearLegacyCookies(toHttpRequest(req), toHttpResponse(res), config);
    next();
  };

/**
 * Sets the `Permissions-Policy` header, which helmet has no built-in support
 * for. The header value is built once at startup from the allowlisted iframe
 * origins (see `buildPermissionsPolicyHeader` in `config/csp.ts`).
 */
export const createPermissionsPolicyMiddleware =
  (headerValue: string) =>
  (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Permissions-Policy', headerValue);
    next();
  };
