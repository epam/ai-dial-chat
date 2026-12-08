import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generators, type AuthorizationParameters } from 'openid-client';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  AUTH_TRANSACTION_TTL_SECONDS,
  sealAuthTransaction,
  type AuthTransaction,
} from '../callback/auth-transaction';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import { SessionService } from '../session/session.service';
import { resolveCallbackUrl } from '../utils/callback-url.util';
import {
  buildAuthRedirectUri,
  findPublicBaseUrl,
  readPublicBaseUrls,
} from '../utils/public-base-url.util';
import type { AuthLoginRequest, AuthLoginResult } from './auth-login.types';

/**
 * The start of the OIDC login: resolves the provider, generates PKCE, state
 * and nonce, validates the return URL, builds the authorization URL and
 * seals the login transaction. `AuthController` writes the transaction
 * cookie, counts the login and issues the redirect.
 */
@Injectable()
export class AuthLoginService {
  constructor(
    private readonly registry: ProviderRegistryService,
    private readonly session: SessionService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Prepares a login for `providerId`. Throws `404` for an unknown provider
   * before `callbackUrl` is looked at, and `400` for an unsafe `callbackUrl`.
   */
  async startLogin({
    providerId,
    callbackUrl: rawCallbackUrl,
  }: AuthLoginRequest): Promise<AuthLoginResult> {
    const { client, config: providerConfig } =
      this.registry.getProvider(providerId);

    const state = generators.state();
    const nonce = generators.nonce();
    const codeVerifier = generators.codeVerifier();
    const codeChallenge = generators.codeChallenge(codeVerifier);

    const publicBaseUrls = readPublicBaseUrls(this.config);
    const [callbackBase, ...additionalCallbackBases] = publicBaseUrls;
    const corsOrigin = this.config.get('CORS_ORIGIN', { infer: true });
    const callbackUrl = resolveCallbackUrl(rawCallbackUrl, {
      authCallbackBaseUrl: callbackBase,
      additionalCallbackBaseUrls: additionalCallbackBases,
      corsOrigin,
    });
    /*
     * The IdP must return the browser to the host it started on: the `tx`
     * and session cookies are host-only. The validated callbackUrl carries
     * the SPA's own origin; any origin that is not a public base URL (a
     * separately served frontend in CORS_ORIGIN) logs in through
     * AUTH_CALLBACK_BASE_URL.
     */
    const redirectBase =
      findPublicBaseUrl(publicBaseUrls, new URL(callbackUrl).origin) ??
      callbackBase;
    const redirectUri = buildAuthRedirectUri(redirectBase, providerId);

    const authorizationParams: AuthorizationParameters = {
      redirect_uri: redirectUri,
      scope: providerConfig.scope,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      ...(providerConfig.audience ? { audience: providerConfig.audience } : {}),
    };
    const authorizationUrl = client.authorizationUrl(authorizationParams);

    const transaction: AuthTransaction = {
      state,
      nonce,
      codeVerifier,
      providerId,
      callbackUrl,
      redirectUri,
    };
    const transactionToken = await sealAuthTransaction(
      this.session,
      transaction,
    );

    return {
      authorizationUrl,
      transactionToken,
      transactionCookieMaxAge: AUTH_TRANSACTION_TTL_SECONDS * 1000,
    };
  }
}
