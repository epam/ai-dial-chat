import { createHash } from 'crypto';
import {
  BadGatewayException,
  Controller,
  Get,
  Logger,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import type { EnvironmentVariables } from '../config/environment.config';
import {
  endResponse,
  expireResponseCookie,
  redirectResponse,
  sendResponseBody,
  setResponseCookie,
  setResponseHeader,
  setResponseStatus,
  type HttpRequest,
  type HttpResponse,
} from '../http';
import {
  ProviderInfoDto,
  UserProfileDto,
} from '../openapi/openapi-response.dto';
import { AdminRoleService } from './admin-role.service';
import {
  AUTH_OUTCOME_ATTRIBUTE,
  AUTH_PROVIDER_ATTRIBUTE,
  AuthCallbackOutcome,
  authCallbackDuration,
  authLoginStarted,
  classifyCallbackFailure,
  elapsedSeconds,
  resolveAuthProvider,
} from './auth-metrics';
import { AuthSource } from './auth-source.enum';
import { AuthCallbackService } from './callback/auth-callback.service';
import {
  clearCookieValue,
  getCookieOptions,
  getSessionCookieName,
  getTransactionCookieName,
  readCookieValue,
  setCookieValue,
} from './cookies/cookie-options';
import { AuthCallbackQueryDto } from './dto/auth-callback.query.dto';
import { LoginQueryDto } from './dto/login-query.dto';
import { ProviderIdParamDto } from './dto/provider-id-param.dto';
import { AuthLoginService } from './login/auth-login.service';
import { AuthLogoutService } from './logout/auth-logout.service';
import { AuthLogoutOutcome } from './logout/auth-logout.types';
import { ProviderRegistryService } from './providers/provider-registry.service';
import {
  getPictureClaim,
  InlinePictureType,
  parseInlinePicture,
  type SessionUser,
} from './session/session.types';

/** Same-origin URL `GET /auth/me` advertises as `pictureUrl` for an inline picture. */
const CURRENT_USER_PICTURE_PATH = '/api/v1/auth/me/picture';

/*
 * The picture path is the same for every user and the response is cached for
 * an hour, so a second user signing in on the same browser would get the first
 * user's cached image (#9890). A query keyed to the user gives each one their
 * own cache entry; the handler ignores it and always serves the session's
 * picture.
 */
const getCurrentUserPictureUrl = (user: SessionUser): string => {
  const userKey = createHash('sha256')
    .update(`${user.providerId}:${user.sub}`)
    .digest('base64url')
    .slice(0, 16);
  return `${CURRENT_USER_PICTURE_PATH}?u=${userKey}`;
};

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly registry: ProviderRegistryService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly adminRoleService: AdminRoleService,
    private readonly callbackService: AuthCallbackService,
    private readonly logoutService: AuthLogoutService,
    private readonly loginService: AuthLoginService,
  ) {}

  @Get('providers')
  @Public()
  @ApiOperation({ summary: 'List configured identity providers' })
  @ApiResponse({
    status: 200,
    description: 'Array of provider descriptors',
    type: [ProviderInfoDto],
  })
  listProviders() {
    return this.registry.listProviders();
  }

  @Get('login/:providerId')
  @Public()
  @ApiOperation({ summary: 'Start OIDC login flow' })
  @ApiParam({
    name: 'providerId',
    description: 'Configured identity provider ID',
    type: String,
    example: 'local',
  })
  @ApiResponse({ status: 302, description: 'Redirect to identity provider' })
  @ApiResponse({ status: 400, description: 'Unsafe callback URL' })
  @ApiResponse({ status: 404, description: 'Unknown provider' })
  async login(
    @Param() params: ProviderIdParamDto,
    @Query() query: LoginQueryDto,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const result = await this.loginService.startLogin({
      providerId: params.providerId,
      callbackUrl: query.callbackUrl,
    });

    setResponseCookie(
      res,
      getTransactionCookieName(this.config),
      result.transactionToken,
      {
        ...getCookieOptions(this.config),
        maxAge: result.transactionCookieMaxAge,
      },
    );
    /*
     * Counted only once the redirect is actually issued, so this is "the BFF started a
     * login" and not "someone requested the login route". A request for an unconfigured
     * provider throws out of `startLogin` above and is visible in the HTTP metrics as a
     * 404 instead of inflating this counter.
     */
    authLoginStarted.add(1, {
      [AUTH_PROVIDER_ATTRIBUTE]: resolveAuthProvider(params.providerId),
    });
    redirectResponse(res, result.authorizationUrl);
  }

  @Get('callback/:providerId')
  @Public()
  @ApiOperation({ summary: 'OIDC authorization callback' })
  @ApiParam({
    name: 'providerId',
    description: 'Configured identity provider ID',
    type: String,
    example: 'local',
  })
  @ApiResponse({ status: 302, description: 'Redirect to app after login' })
  @ApiResponse({
    status: 400,
    description: 'State mismatch or missing tx cookie',
  })
  @ApiResponse({ status: 502, description: 'Token exchange failed' })
  async callback(
    @Param() params: ProviderIdParamDto,
    @Query() query: AuthCallbackQueryDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const startedAt = process.hrtime.bigint();
    const provider = resolveAuthProvider(params.providerId);
    let outcome = AuthCallbackOutcome.Success;
    try {
      await this.processCallback(params, query, req, res);
    } catch (err) {
      outcome = classifyCallbackFailure(err);
      throw err;
    } finally {
      authCallbackDuration.record(elapsedSeconds(startedAt), {
        [AUTH_PROVIDER_ATTRIBUTE]: provider,
        [AUTH_OUTCOME_ATTRIBUTE]: outcome,
      });
    }
  }

  /*
   * The measured body of `callback()`. Kept as a separate method so the one terminal
   * duration observation is recorded on every exit path — including the exceptions the
   * validation steps throw — without threading a timer through the flow.
   */
  private async processCallback(
    params: ProviderIdParamDto,
    query: AuthCallbackQueryDto,
    req: HttpRequest,
    res: HttpResponse,
  ): Promise<void> {
    const cookies = req.cookies;
    const result = await this.callbackService.completeCallback({
      providerId: params.providerId,
      query,
      cookies,
      requestUrl: req.url,
    });

    setCookieValue(
      res,
      getSessionCookieName(this.config),
      result.sessionToken,
      {
        ...getCookieOptions(this.config),
        maxAge: result.sessionCookieMaxAge,
      },
      cookies,
    );
    expireResponseCookie(
      res,
      getTransactionCookieName(this.config),
      getCookieOptions(this.config),
    );

    redirectResponse(res, result.redirectUrl);
  }

  @Post('logout')
  @Public()
  @ApiOperation({ summary: 'Log out and clear session cookie' })
  @ApiResponse({ status: 302, description: 'Redirect after logout' })
  @ApiResponse({
    status: 200,
    description:
      'No-op success for a header-authenticated caller (no session to clear)',
  })
  async logout(
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const cookieName = getSessionCookieName(this.config);
    const requestCookies = req.cookies;
    const result = await this.logoutService.logout(
      {
        headers: req.headers,
        sessionToken: readCookieValue(requestCookies, cookieName),
      },
      () =>
        clearCookieValue(
          res,
          cookieName,
          getCookieOptions(this.config),
          requestCookies,
        ),
    );
    /* A header-authenticated caller gets a plain no-op success, not the cookie/redirect flow. */
    if (result.outcome === AuthLogoutOutcome.HeaderNoop) {
      setResponseStatus(res, 200);
      endResponse(res);
      return;
    }
    redirectResponse(res, result.redirectUrl);
  }

  @Get('me')
  @ApiCookieAuth('session')
  @ApiSecurity('bearer')
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({
    status: 200,
    description: 'Current user profile',
    type: UserProfileDto,
  })
  @ApiResponse({ status: 401, description: 'No valid session' })
  getCurrentUser(
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
  ) {
    const user = req.user as SessionUser;
    if (req.authSource === AuthSource.Cookie && user.csrf) {
      setResponseHeader(res, 'X-CSRF-Token', user.csrf);
    }
    const pictureUrl = user.hasInlinePicture
      ? getCurrentUserPictureUrl(user)
      : getPictureClaim(user.claims);
    return {
      sub: user.sub,
      providerId: user.providerId,
      claims: user.claims,
      bucket: user.bucket,
      isAdmin: this.adminRoleService.isAdmin(user),
      ...(pictureUrl ? { pictureUrl } : {}),
    };
  }

  @Get('me/picture')
  @ApiCookieAuth('session')
  @ApiOperation({
    summary: 'Get current user profile picture',
    description:
      'Serves the inline (data: URL) profile picture the identity provider ' +
      'returns from UserInfo. Only advertised through `pictureUrl` on ' +
      '`GET /auth/me` when the session has one.',
  })
  @ApiResponse({
    status: 200,
    description: 'Profile picture bytes',
    content: Object.fromEntries(
      Object.values(InlinePictureType).map((type) => [
        type,
        { schema: { type: 'string', format: 'binary' } },
      ]),
    ),
  })
  @ApiResponse({ status: 401, description: 'No valid session' })
  @ApiResponse({
    status: 404,
    description: 'The session has no inline profile picture',
  })
  @ApiResponse({
    status: 502,
    description: 'The identity provider UserInfo lookup failed',
  })
  async getCurrentUserPicture(
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ) {
    const user = req.user as SessionUser;
    if (!user.hasInlinePicture) {
      throw new NotFoundException('No profile picture');
    }
    const { client } = this.registry.getProvider(user.providerId);
    if (!client.issuer.metadata.userinfo_endpoint) {
      throw new NotFoundException('No profile picture');
    }

    let userInfo: Record<string, unknown>;
    try {
      userInfo = await client.userinfo(user.at);
    } catch {
      this.logger.warn('userinfo: picture lookup failed');
      throw new BadGatewayException('Profile picture lookup failed');
    }
    const picture =
      userInfo['sub'] === user.sub ? parseInlinePicture(userInfo) : undefined;
    if (!picture) {
      throw new NotFoundException('No profile picture');
    }

    setResponseHeader(res, 'Content-Type', picture.contentType);
    setResponseHeader(res, 'Cache-Control', 'private, max-age=3600');
    sendResponseBody(res, picture.data);
  }
}
