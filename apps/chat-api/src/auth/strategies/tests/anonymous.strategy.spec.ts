import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getBearerAuthHeaders,
  registerAnonymousApiKey,
} from '../../../common/utils/auth-header';
import type { EnvironmentVariables } from '../../../config/environment.config';
import { AuthSource } from '../../auth-source.enum';
import type { BucketService } from '../../bucket/bucket.service';
import { resolvePrincipalKey } from '../../session/principal-key';
import { AnonymousStrategy } from '../anonymous.strategy';

const API_KEY = 'dial-api-key';

const buildStrategy = (
  enabled: boolean,
  getUserBucket = vi.fn().mockResolvedValue({ bucket: 'shared-bucket' }),
) => {
  const values: Partial<EnvironmentVariables> = {
    AUTH_ANONYMOUS_ENABLED: enabled,
    DIAL_API_KEY: API_KEY,
  };
  const config = {
    get: (key: keyof EnvironmentVariables) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
  const strategy = new AnonymousStrategy(
    { getUserBucket } as unknown as BucketService,
    config,
  );
  strategy.onModuleInit();
  return { strategy, getUserBucket };
};

describe('AnonymousStrategy', () => {
  afterEach(() => registerAnonymousApiKey(undefined));

  it('claims nothing when disabled', async () => {
    const { strategy } = buildStrategy(false);
    expect(strategy.supports()).toBe(false);
    expect(getBearerAuthHeaders(API_KEY)).toEqual({
      Authorization: `Bearer ${API_KEY}`,
    });
  });

  it('serves a shared anonymous user carrying DIAL_API_KEY', async () => {
    const { strategy } = buildStrategy(true);
    expect(strategy.supports()).toBe(true);
    expect(strategy.source).toBe(AuthSource.Anonymous);
    await expect(strategy.authenticate()).resolves.toEqual({
      sub: 'anonymous',
      providerId: 'anonymous',
      claims: {},
      at: API_KEY,
      bucket: 'shared-bucket',
    });
  });

  it('sends DIAL_API_KEY to DIAL Core as Api-Key, other tokens as Bearer', () => {
    buildStrategy(true);
    expect(getBearerAuthHeaders(API_KEY)).toEqual({ 'Api-Key': API_KEY });
    expect(getBearerAuthHeaders('oidc-token')).toEqual({
      Authorization: 'Bearer oidc-token',
    });
  });

  it('resolves the bucket once for all requests', async () => {
    const { strategy, getUserBucket } = buildStrategy(true);
    await Promise.all([strategy.authenticate(), strategy.authenticate()]);
    await strategy.authenticate();
    expect(getUserBucket).toHaveBeenCalledTimes(1);
    expect(getUserBucket).toHaveBeenCalledWith(API_KEY);
  });

  it('answers 503 on a failed bucket lookup and retries on the next request', async () => {
    const getUserBucket = vi
      .fn()
      .mockRejectedValueOnce(new Error('core down'))
      .mockResolvedValue({ bucket: 'shared-bucket' });
    const { strategy } = buildStrategy(true, getUserBucket);
    await expect(strategy.authenticate()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(strategy.authenticate()).resolves.toMatchObject({
      bucket: 'shared-bucket',
    });
  });

  it('reports no user on the optional path until the bucket is known', async () => {
    const { strategy, getUserBucket } = buildStrategy(true);
    await expect(strategy.authenticateOptional()).resolves.toBeNull();
    expect(getUserBucket).not.toHaveBeenCalled();
    await strategy.authenticate();
    await expect(strategy.authenticateOptional()).resolves.toMatchObject({
      sub: 'anonymous',
    });
  });

  it('gives every anonymous caller one principal key, apart from header callers', async () => {
    const { strategy } = buildStrategy(true);
    const user = await strategy.authenticate();
    expect(resolvePrincipalKey(user, AuthSource.Anonymous)).toBe('a:anonymous');
    expect(resolvePrincipalKey(user, AuthSource.Header)).toBe(
      'h:anonymous:anonymous',
    );
  });
});
