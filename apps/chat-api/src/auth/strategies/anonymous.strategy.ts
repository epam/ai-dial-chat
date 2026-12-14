import {
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { registerAnonymousApiKey } from '../../common/utils/auth-header';
import {
  describeErrorForLog,
  redactStackForLog,
} from '../../common/utils/log-safe';
import type { EnvironmentVariables } from '../../config/environment.config';
import { AuthSource } from '../auth-source.enum';
import { BucketService } from '../bucket/bucket.service';
import type { SessionUser } from '../session/session.types';
import type { AuthStrategy } from './auth-strategy.interface';

export const ANONYMOUS_PROVIDER_ID = 'anonymous';
export const ANONYMOUS_SUB = 'anonymous';

/**
 * AUTH_ANONYMOUS_ENABLED: serves a request that carries no other credential
 * as one shared `anonymous` user, whose DIAL Core calls use DIAL_API_KEY.
 *
 * It must stay last in `AUTH_STRATEGIES`: a cookie session or bearer token,
 * when present, still decides the request, so a deployment can run anonymous
 * mode next to identity providers.
 *
 * Every anonymous caller shares the key's DIAL Core bucket — and therefore
 * every conversation, file and prompt in it. Use it only where whoever can
 * reach the deployment is allowed to see all of that.
 */
@Injectable()
export class AnonymousStrategy implements AuthStrategy, OnModuleInit {
  readonly source = AuthSource.Anonymous;

  private readonly logger = new Logger(AnonymousStrategy.name);
  private readonly enabled: boolean;
  private readonly apiKey: string;
  private bucket: Promise<string> | undefined;

  constructor(
    private readonly bucketService: BucketService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.enabled =
      config.get('AUTH_ANONYMOUS_ENABLED', { infer: true }) ?? false;
    this.apiKey = config.get('DIAL_API_KEY', { infer: true })?.trim() ?? '';
  }

  onModuleInit(): void {
    if (!this.enabled) return;
    registerAnonymousApiKey(this.apiKey);
    this.logger.warn(
      'AUTH_ANONYMOUS_ENABLED is on: requests without credentials share one DIAL_API_KEY identity and its bucket',
    );
  }

  supports(): boolean {
    return this.enabled;
  }

  async authenticate(): Promise<SessionUser> {
    return this.toUser(await this.resolveBucket());
  }

  /*
   * No side effects beyond the one-time bucket lookup, which every anonymous
   * request shares; before it has completed, the optional path reports no
   * user rather than starting a DIAL Core call.
   */
  async authenticateOptional(): Promise<SessionUser | null> {
    if (!this.enabled || !this.bucket) return null;
    try {
      return this.toUser(await this.bucket);
    } catch {
      return null;
    }
  }

  private toUser(bucket: string): SessionUser {
    return {
      sub: ANONYMOUS_SUB,
      providerId: ANONYMOUS_PROVIDER_ID,
      claims: {},
      at: this.apiKey,
      bucket,
    };
  }

  /* Resolved once; a failed lookup is forgotten so the next request retries. */
  private resolveBucket(): Promise<string> {
    this.bucket ??= this.bucketService.getUserBucket(this.apiKey).then(
      ({ bucket }) => bucket,
      (err: unknown) => {
        this.bucket = undefined;
        this.logger.error(
          `Bucket resolution failed for anonymous mode: ${describeErrorForLog(err)}`,
          redactStackForLog(err),
        );
        throw new ServiceUnavailableException(
          'Unable to resolve the anonymous bucket — DIAL Core unavailable',
        );
      },
    );
    return this.bucket;
  }
}
