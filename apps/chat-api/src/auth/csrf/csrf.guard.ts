import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import type { EnvironmentVariables } from '../../config/environment.config';
import type { HttpRequest } from '../../http';
import { AuthSource } from '../auth-source.enum';
import type { SessionUser } from '../session/session.types';
import { parseOrigin } from '../utils/public-base-url.util';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export enum CsrfErrorCode {
  Invalid = 'CSRF_INVALID',
}

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<HttpRequest>();

    if (SAFE_METHODS.has(req.method)) {
      return true;
    }

    // Public routes (login, callback, logout, health, themes) skip CSRF.
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    /*
     * Header-authenticated callers explicitly attach the Authorization header
     * themselves — unlike a cookie, a browser never sends it automatically,
     * so there is no ambient-credential forgery for CSRF to defend against.
     * Non-browser callers also have no Origin/Referer and no prior CSRF
     * handshake, so enforcing the checks below would make every mutating
     * header-authenticated request fail unconditionally. See `openspec/changes/archive/2026-08-07-bff-header-token-auth/design.md`
     * Decision 5 (bff-header-token-auth) for the full reasoning.
     */
    if (req.authSource === AuthSource.Header) {
      return true;
    }

    /*
     * An anonymous request carries no credential at all, so there is nothing
     * ambient for a forged request to borrow: any page can already make the
     * same call as itself.
     */
    if (req.authSource === AuthSource.Anonymous) {
      return true;
    }

    this.validateOrigin(req);
    this.validateToken(req);
    return true;
  }

  private validateOrigin(req: HttpRequest): void {
    const corsOrigin = this.config.get('CORS_ORIGIN', { infer: true });
    /*
     * The SPA is also served on each AUTH_ADDITIONAL_CALLBACK_BASE_URLS
     * entry (an application proxy URL in front of the same deployment), and
     * its requests carry that origin.
     */
    const allowedOrigins = new Set<string>([new URL(corsOrigin).origin]);
    for (const baseUrl of this.config.get(
      'AUTH_ADDITIONAL_CALLBACK_BASE_URLS',
      { infer: true },
    ) ?? []) {
      const origin = parseOrigin(baseUrl);
      if (origin) allowedOrigins.add(origin);
    }

    const originHeader = req.headers['origin'];
    const refererHeader = req.headers['referer'];

    // Express headers can be string | string[] — normalise to string
    const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
    const referer = Array.isArray(refererHeader)
      ? refererHeader[0]
      : refererHeader;

    /* An unparsable Referer is an untrusted origin (403), not a server error. */
    const candidate = origin ?? parseOrigin(referer);
    if (!candidate || !allowedOrigins.has(candidate)) {
      throw new ForbiddenException('Origin check failed');
    }
  }

  private validateToken(req: HttpRequest): void {
    const user = req.user as SessionUser | undefined;
    if (!user) {
      throw new ForbiddenException('No session for CSRF check');
    }

    // Express headers can be string | string[] — normalise to string
    const raw = req.headers['x-csrf-token'];
    const headerToken = Array.isArray(raw) ? raw[0] : raw;
    if (!headerToken || headerToken !== user.csrf) {
      throw new ForbiddenException({
        code: CsrfErrorCode.Invalid,
        error: 'Forbidden',
        message: 'Invalid CSRF token',
        statusCode: 403,
      });
    }
  }
}
