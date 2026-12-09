import {
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import {
  describeErrorForLog,
  redactStackForLog,
} from '../../common/utils/log-safe';
import type { EnvironmentVariables } from '../../config/environment.config';
import { AuthSource } from '../auth-source.enum';
import { BucketService } from '../bucket/bucket.service';
import {
  clearCookieValue,
  getCookieOptions,
  getSessionCookieName,
  readCookieValue,
  setCookieValue,
} from '../cookies/cookie-options';
import { GenerationCredentialsService } from '../credentials/generation-credentials.service';
import { RefreshService } from '../refresh/refresh.service';
import { cookiePrincipalKey } from '../session/principal-key';
import {
  getSessionCookieMaxAge,
  InvalidSessionException,
} from '../session/session-expiration';
import { SessionService } from '../session/session.service';
import type { SessionPayload, SessionUser } from '../session/session.types';
import type {
  AuthenticateOptions,
  AuthStrategy,
} from './auth-strategy.interface';

@Injectable()
export class CookieSessionStrategy implements AuthStrategy {
  readonly source = AuthSource.Cookie;

  private readonly logger = new Logger(CookieSessionStrategy.name);

  constructor(
    private readonly session: SessionService,
    private readonly refresh: RefreshService,
    private readonly bucket: BucketService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly credentials: GenerationCredentialsService,
  ) {}

  supports(req: Request): boolean {
    const cookieName = getSessionCookieName(this.config);
    return Boolean(
      readCookieValue(
        req.cookies as Record<string, string> | undefined,
        cookieName,
      ),
    );
  }

  async authenticate(
    req: Request,
    res: Response,
    options?: AuthenticateOptions,
  ): Promise<SessionUser> {
    try {
      return await this.authenticateSession(req, res, options);
    } catch (err) {
      if (err instanceof InvalidSessionException) {
        clearCookieValue(
          res,
          getSessionCookieName(this.config),
          getCookieOptions(this.config),
          req.cookies as Record<string, string> | undefined,
        );
      }
      throw err;
    }
  }

  private async authenticateSession(
    req: Request,
    res: Response,
    options?: AuthenticateOptions,
  ): Promise<SessionUser> {
    let payload: SessionPayload;
    try {
      payload = await this.session.decryptFromRequest(req);
    } catch {
      throw new InvalidSessionException('Invalid session');
    }
    const remainingLifetime = getSessionCookieMaxAge(payload);

    /*
     * Keep the CSRF token stable across access-token refreshes. Rotating it
     * together with the session cookie creates a race where another in-flight
     * request or browser tab sends the previous header with the new cookie.
     */
    const csrfForCurrentRequest = payload.csrf;

    let refreshRaceAbsorbed = false;
    const now = Math.floor(Date.now() / 1000);
    const accessTokenNearExpiry = payload.at_exp < now + 60;
    const sessionNearExpiry = remainingLifetime < 60000;
    /*
     * A route that starts a long-running generation renews once half of the token's
     * lifetime is spent, so the generation starts with nearly a full lifetime.
     */
    const isHeadroomDue =
      options?.requireAccessTokenHeadroom === true &&
      payload.at_exp > payload.iat &&
      payload.at_exp - now < (payload.at_exp - payload.iat) / 2;
    const isRenewalRequired = accessTokenNearExpiry || sessionNearExpiry;
    /* Renew before either the access token or the effective session deadline expires. */
    if (payload.rt && (isRenewalRequired || isHeadroomDue)) {
      try {
        const result = await this.refresh.refresh(payload);
        payload = result.payload;
        refreshRaceAbsorbed = !result.refreshed;
        if (result.refreshed) {
          const newToken = await this.session.encrypt(payload);
          const cookieName = getSessionCookieName(this.config);
          const cookieMaxAge = getSessionCookieMaxAge(payload);
          setCookieValue(
            res,
            cookieName,
            newToken,
            {
              ...getCookieOptions(this.config),
              maxAge: cookieMaxAge,
            },
            req.cookies as Record<string, string> | undefined,
          );
          res.setHeader('X-CSRF-Token', payload.csrf);
        }
      } catch (err) {
        /* The current token still has over a minute left: a failed headroom renewal is not a rejection. */
        if (!isRenewalRequired && !(err instanceof InvalidSessionException)) {
          const message = `Headroom token refresh failed; continuing with the current token: ${describeErrorForLog(err)}`;
          if (err instanceof HttpException) {
            this.logger.warn(message);
          } else {
            /* Not an identity-provider answer but a bug: keep its redacted stack so it can be located. */
            this.logger.error(message, redactStackForLog(err));
          }
        } else if (err instanceof UnauthorizedException) {
          throw err;
        } else {
          /* An unknown failure: keep its redacted stack so it can be located. */
          this.logger.error(
            `Unexpected error during token refresh: ${describeErrorForLog(err)}`,
            redactStackForLog(err),
          );
          throw new UnauthorizedException();
        }
      }
    }

    if (!payload.bucket) {
      try {
        const { bucket } = await this.bucket.getUserBucket(payload.at);
        payload = { ...payload, bucket };
        if (!refreshRaceAbsorbed) {
          const newToken = await this.session.encrypt(payload);
          const cookieName = getSessionCookieName(this.config);
          const cookieMaxAge = getSessionCookieMaxAge(payload);
          setCookieValue(
            res,
            cookieName,
            newToken,
            {
              ...getCookieOptions(this.config),
              maxAge: cookieMaxAge,
            },
            req.cookies as Record<string, string> | undefined,
          );
        }
      } catch (err) {
        if (err instanceof UnauthorizedException) throw err;
        this.logger.error(
          `Lazy bucket resolution failed: ${describeErrorForLog(err)}`,
          redactStackForLog(err),
        );
        throw new ServiceUnavailableException(
          'Unable to resolve user bucket — DIAL Core unavailable',
        );
      }
    }

    /* Guard: throws if the session deadline crossed zero during async bucket resolution. */
    getSessionCookieMaxAge(payload);
    if (
      refreshRaceAbsorbed &&
      payload.at_exp <= Math.floor(Date.now() / 1000)
    ) {
      throw new UnauthorizedException(
        'Access token expired during refresh recovery',
      );
    }
    /* A generation of this session on this instance uses the freshest token it was offered. */
    this.credentials.bind(req, payload);
    this.credentials.offer(
      cookiePrincipalKey(payload.sid),
      payload.at,
      payload.at_exp,
    );
    return {
      sid: payload.sid,
      sub: payload.sub,
      providerId: payload.providerId,
      claims: payload.claims,
      at: payload.at,
      csrf: csrfForCurrentRequest,
      bucket: payload.bucket,
      hasInlinePicture: payload.pic === true,
    };
  }

  /**
   * No-side-effect variant for `OptionalSessionGuard`: decrypts the cookie
   * if present but never refreshes an expiring access token, never resolves
   * the bucket, and never mutates the response — an expired access token is
   * treated as "no session" rather than triggering a refresh. Token refresh
   * stays exclusive to `authenticate()` on protected routes.
   */
  async authenticateOptional(req: Request): Promise<SessionUser | null> {
    let payload: SessionPayload;
    try {
      payload = await this.session.decryptFromRequest(req);
      getSessionCookieMaxAge(payload);
      if (payload.at_exp <= Math.floor(Date.now() / 1000)) {
        return null;
      }
    } catch {
      return null;
    }

    return {
      sid: payload.sid,
      sub: payload.sub,
      providerId: payload.providerId,
      claims: payload.claims,
      at: payload.at,
      csrf: payload.csrf,
      bucket: payload.bucket,
      hasInlinePicture: payload.pic === true,
    };
  }
}
