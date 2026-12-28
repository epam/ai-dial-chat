import { Injectable, Logger } from '@nestjs/common';
import { describeErrorForLog } from '../../common/utils/log-safe';
import type { HttpRequest } from '../../http';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import {
  RefreshService,
  RefreshTokenRejectedException,
} from '../refresh/refresh.service';
import { cookiePrincipalKey } from '../session/principal-key';
import {
  InvalidSessionException,
  SessionExpiredDuringRefreshException,
} from '../session/session-expiration';
import type { SessionPayload } from '../session/session.types';
import type { GenerationCredentials } from './generation-credentials.types';

/** A generation renews in-stream once every known token expires within this many seconds. */
const RENEW_BEFORE_EXPIRY_SECONDS = 60;
/** After an identity-provider failure, the next in-stream renewal waits at least this long. */
const RENEWAL_RETRY_DELAY_MS = 30_000;

/** A renewal failure that no retry can fix: the refresh token or the session itself is spent. */
const isPermanentRenewalFailure = (err: unknown): boolean =>
  err instanceof RefreshTokenRejectedException ||
  err instanceof InvalidSessionException ||
  err instanceof SessionExpiredDuringRefreshException;

/** An access token and its expiry in Unix seconds. */
interface KnownToken {
  at: string;
  atExp: number;
}

/** The session an opted-in provider's generations renew from (`AUTH_<PROVIDER>_REUSABLE_REFRESH_TOKEN`). */
interface RenewalState {
  /** The session with the latest refresh token this instance obtained; never written to a cookie. */
  payload: SessionPayload;
  /** The session's rolling deadline when the generation started; a renewal never extends it. */
  sessionExp: number;
  /** The renewal in flight, shared by concurrent callers. */
  inFlight?: Promise<void>;
  /** Epoch ms before which a renewal that hit an identity-provider failure is not retried. */
  retryAfter?: number;
}

/** What this instance knows for one cookie principal while a generation needs it. */
interface CredentialEntry {
  /** The freshest token offered for the principal, unless the session logged out. */
  latest?: KnownToken;
  /** Set by logout: later offers are ignored. */
  isForgotten: boolean;
  /** Live handles; the entry is dropped when the last one is released. */
  holders: number;
  /** Callbacks waiting for a fresher token (`waitForFresh`). */
  waiters: Set<(token: KnownToken) => void>;
  /** Set only for a provider that declares reusable refresh tokens, until its refresh token is rejected. */
  renewal?: RenewalState;
}

/** The cookie session that authenticated a request, recorded by `CookieSessionStrategy`. */
interface BoundSession {
  principalKey: string;
  token: KnownToken;
  /** The full session, kept only for a provider that declares reusable refresh tokens. */
  renewable?: SessionPayload;
}

/** A source that only ever has the start token: header-token generations. */
const staticCredentials = (token: string): GenerationCredentials => ({
  initialToken: token,
  canWait: false,
  current: async () => token,
  fresherThan: async () => undefined,
  waitForFresh: async () => undefined,
  retain: () => staticCredentials(token),
  release: () => undefined,
});

/**
 * Remembers, per instance and in memory only, the latest access token of each cookie
 * session that has a running generation or a deferred write here, and hands
 * generations a {@link GenerationCredentials} source over it
 * (`generation-credential-freshness`). Nothing is kept for a session no generation
 * holds, and nothing here ever sets or reads a cookie. For a provider that declares
 * reusable refresh tokens, a generation whose known tokens all expire within 60 s
 * renews in-stream through `RefreshService`; the renewed tokens stay in memory.
 */
@Injectable()
export class GenerationCredentialsService {
  private readonly logger = new Logger(GenerationCredentialsService.name);
  private readonly entries = new Map<string, CredentialEntry>();
  private readonly bound = new WeakMap<HttpRequest, BoundSession>();

  constructor(
    private readonly refresh: RefreshService,
    private readonly registry: ProviderRegistryService,
  ) {}

  /**
   * Records the cookie session that authenticated `req`, so a generation started by
   * this request can acquire its credentials. The record lives as long as the request.
   * @param req - the authenticated request
   * @param payload - its decrypted session, after any refresh
   */
  bind(req: HttpRequest, payload: SessionPayload): void {
    this.bound.set(req, {
      principalKey: cookiePrincipalKey(payload.sid),
      token: { at: payload.at, atExp: payload.at_exp },
      ...(this.isRenewable(payload) ? { renewable: payload } : {}),
    });
  }

  /**
   * Offers the token an accepted cookie request carries. It replaces the known token
   * only for a principal some generation holds, and only when it expires later.
   * @param principalKey - cookie principal key (`c:<sid>`)
   * @param at - access token
   * @param atExp - its expiry, Unix seconds
   */
  offer(principalKey: string, at: string, atExp: number): void {
    const entry = this.entries.get(principalKey);
    if (!entry) return;
    this.updateLatest(entry, { at, atExp });
  }

  /**
   * Drops the token known for a logged-out session; its generations keep only their
   * start tokens.
   * @param principalKey - cookie principal key (`c:<sid>`)
   */
  forget(principalKey: string): void {
    const entry = this.entries.get(principalKey);
    if (!entry) return;
    entry.latest = undefined;
    entry.renewal = undefined;
    entry.isForgotten = true;
  }

  /**
   * Credentials for a generation started by `req`. A cookie request gets a source over
   * its session's known token; a header-token request gets a static source.
   * @param req - the request that starts the generation, already authenticated
   */
  acquire(req: HttpRequest): GenerationCredentials {
    const initialToken = req.user?.at ?? '';
    const session = this.bound.get(req);
    if (!session) return staticCredentials(initialToken);
    const entry = this.entries.get(session.principalKey) ?? {
      isForgotten: false,
      holders: 0,
      waiters: new Set(),
    };
    this.entries.set(session.principalKey, entry);
    if (
      !entry.isForgotten &&
      (!entry.latest || session.token.atExp > entry.latest.atExp)
    ) {
      entry.latest = session.token;
    }
    if (!entry.isForgotten && !entry.renewal && session.renewable) {
      entry.renewal = {
        payload: session.renewable,
        sessionExp: session.renewable.session_exp,
      };
    }
    return this.createHandle(session.principalKey, session.token);
  }

  private createHandle(
    principalKey: string,
    initial: KnownToken,
  ): GenerationCredentials {
    const entry = this.entries.get(principalKey);
    if (!entry) throw new Error('Credential entry is missing');
    entry.holders += 1;
    let isReleased = false;
    const freshest = (): KnownToken =>
      entry.latest && entry.latest.atExp > initial.atExp
        ? entry.latest
        : initial;
    const expiryOf = (token: string): number => {
      if (entry.latest?.at === token) return entry.latest.atExp;
      return token === initial.at ? initial.atExp : 0;
    };
    const laterThan = (rejected: string): KnownToken | undefined => {
      const candidate = freshest();
      return candidate.at !== rejected && candidate.atExp > expiryOf(rejected)
        ? candidate
        : undefined;
    };
    const renewIfExpiring = async (): Promise<void> => {
      const expiresIn = freshest().atExp - Math.floor(Date.now() / 1000);
      if (expiresIn < RENEW_BEFORE_EXPIRY_SECONDS) await this.renew(entry);
    };
    const handle: GenerationCredentials = {
      initialToken: initial.at,
      canWait: true,
      current: async () => {
        await renewIfExpiring();
        return freshest().at;
      },
      fresherThan: async (rejected) => {
        const known = laterThan(rejected);
        if (known) return known.at;
        /* The rejection itself says the known tokens are spent. */
        await this.renew(entry);
        return laterThan(rejected)?.at;
      },
      waitForFresh: (rejected, deadlineMs, signal) =>
        this.waitForFresh(
          entry,
          rejected,
          expiryOf(rejected),
          laterThan(rejected),
          deadlineMs,
          signal,
        ),
      retain: () => this.createHandle(principalKey, initial),
      release: () => {
        if (isReleased) return;
        isReleased = true;
        entry.holders -= 1;
        if (entry.holders === 0 && this.entries.get(principalKey) === entry) {
          this.entries.delete(principalKey);
        }
      },
    };
    return handle;
  }

  private updateLatest(entry: CredentialEntry, token: KnownToken): void {
    if (entry.isForgotten) return;
    if (entry.latest && token.atExp <= entry.latest.atExp) return;
    entry.latest = token;
    for (const wake of [...entry.waiters]) wake(token);
  }

  private isRenewable(payload: SessionPayload): boolean {
    if (!payload.rt) return false;
    try {
      return (
        this.registry.getProvider(payload.providerId).config
          .reusableRefreshToken === true
      );
    } catch {
      return false;
    }
  }

  /**
   * Renews the principal's access token from its refresh token, once for concurrent
   * callers, without touching any cookie. An identity-provider failure keeps the known
   * tokens and holds off the next attempt for {@link RENEWAL_RETRY_DELAY_MS}; a rejected
   * refresh token or an invalid session ends renewal for the entry.
   */
  private async renew(entry: CredentialEntry): Promise<void> {
    const renewal = entry.renewal;
    if (!renewal || entry.isForgotten) return;
    if (renewal.inFlight) {
      await renewal.inFlight;
      return;
    }
    if (renewal.retryAfter != null && Date.now() < renewal.retryAfter) return;
    if (Math.floor(Date.now() / 1000) >= renewal.sessionExp) return;
    renewal.inFlight = (async () => {
      try {
        const result = await this.refresh.refresh(renewal.payload);
        if (!result.refreshed) {
          /* An absorbed `invalid_grant`: this refresh token was already exchanged elsewhere. */
          this.stopRenewal(entry, renewal, 'the refresh token was rejected');
          return;
        }
        renewal.payload = {
          ...result.payload,
          session_exp: renewal.sessionExp,
        };
        renewal.retryAfter = undefined;
        this.updateLatest(entry, {
          at: result.payload.at,
          atExp: result.payload.at_exp,
        });
      } catch (err) {
        if (isPermanentRenewalFailure(err)) {
          this.stopRenewal(entry, renewal, describeErrorForLog(err));
          return;
        }
        renewal.retryAfter = Date.now() + RENEWAL_RETRY_DELAY_MS;
        this.logger.warn(
          `In-stream token renewal failed: ${describeErrorForLog(err)}`,
        );
      } finally {
        renewal.inFlight = undefined;
      }
    })();
    await renewal.inFlight;
  }

  /**
   * Drops the entry's renewal state, refresh token included, once that token can never
   * be exchanged again. A later generation of the session re-arms renewal from its own
   * request's session.
   */
  private stopRenewal(
    entry: CredentialEntry,
    renewal: RenewalState,
    reason: string,
  ): void {
    if (entry.renewal === renewal) entry.renewal = undefined;
    this.logger.warn(`In-stream token renewal stopped: ${reason}`);
  }

  private waitForFresh(
    entry: CredentialEntry,
    rejected: string,
    rejectedExp: number,
    known: KnownToken | undefined,
    deadlineMs: number,
    signal: AbortSignal,
  ): Promise<string | undefined> {
    if (known) return Promise.resolve(known.at);
    if (signal.aborted || Date.now() >= deadlineMs) {
      return Promise.resolve(undefined);
    }
    return new Promise((resolve) => {
      const finish = (token: string | undefined): void => {
        clearTimeout(timer);
        entry.waiters.delete(onOffer);
        signal.removeEventListener('abort', onAbort);
        resolve(token);
      };
      const onOffer = (token: KnownToken): void => {
        if (token.at !== rejected && token.atExp > rejectedExp) {
          finish(token.at);
        }
      };
      const onAbort = (): void => finish(undefined);
      const timer = setTimeout(
        () => finish(undefined),
        Math.max(0, deadlineMs - Date.now()),
      );
      timer.unref?.();
      entry.waiters.add(onOffer);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }
}
