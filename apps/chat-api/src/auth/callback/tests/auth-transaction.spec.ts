import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import type { KeysService } from '../../keys/keys.service';
import { AuthProviderId } from '../../providers/provider.types';
import { SessionService } from '../../session/session.service';
import type { SessionPayload } from '../../session/session.types';
import {
  AUTH_TRANSACTION_TTL_SECONDS,
  openAuthTransaction,
  sealAuthTransaction,
  type AuthTransaction,
} from '../auth-transaction';

const NOW_MS = Date.UTC(2026, 11, 7, 12, 0, 0);
const NOW_SECONDS = NOW_MS / 1000;

const transaction: AuthTransaction = {
  state: 'state-1',
  nonce: 'nonce-1',
  codeVerifier: 'verifier-1',
  providerId: AuthProviderId.Google,
  callbackUrl: 'http://localhost:4207/conversation',
  redirectUri: 'http://localhost:5000/api/v1/auth/callback/google',
};

const buildSession = (key: number): SessionService =>
  new SessionService(
    {
      activeKey: new Uint8Array(32).fill(key),
      previousKey: undefined,
    } as KeysService,
    {
      get: () => undefined,
    } as unknown as ConfigService<EnvironmentVariables, true>,
  );

/* Asserts both the exception class and its message, which the callback answers with. */
const expectBadRequest = async (
  pending: Promise<unknown>,
  message: string,
): Promise<void> => {
  const rejection = await pending.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(rejection).toBeInstanceOf(BadRequestException);
  expect((rejection as BadRequestException).message).toBe(message);
};

describe('auth transaction envelope', () => {
  let session: SessionService;

  const sealEnvelope = (overrides: Partial<SessionPayload>): Promise<string> =>
    session.encrypt({
      v: 2,
      sid: 'sid-1',
      providerId: transaction.providerId,
      sub: '',
      at: JSON.stringify(transaction),
      rt: '',
      at_exp: NOW_SECONDS + 60,
      session_exp: NOW_SECONDS + 60,
      iat: NOW_SECONDS,
      csrf: 'csrf-1',
      claims: {},
      bucket: '',
      ...overrides,
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW_MS);
    session = buildSession(7);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens the transaction it sealed unchanged', async () => {
    const token = await sealAuthTransaction(session, transaction);

    await expect(openAuthTransaction(session, token)).resolves.toEqual(
      transaction,
    );
  });

  it('seals the transaction in an envelope with no session data that expires after the transaction lifetime', async () => {
    const token = await sealAuthTransaction(session, transaction);

    const envelope = await session.decrypt(token);
    expect(AUTH_TRANSACTION_TTL_SECONDS).toBe(600);
    expect(envelope).toEqual({
      v: 2,
      sid: expect.any(String),
      providerId: AuthProviderId.Google,
      sub: '',
      at: JSON.stringify(transaction),
      rt: '',
      at_exp: NOW_SECONDS + 600,
      session_exp: NOW_SECONDS + 600,
      iat: NOW_SECONDS,
      csrf: expect.any(String),
      claims: {},
      bucket: '',
    });
    expect(envelope.sid).not.toBe(envelope.csrf);
  });

  it('rejects a transaction whose lifetime has passed as expired', async () => {
    const token = await sealAuthTransaction(session, transaction);
    vi.setSystemTime(NOW_MS + AUTH_TRANSACTION_TTL_SECONDS * 1000);

    await expectBadRequest(
      openAuthTransaction(session, token),
      'Transaction expired',
    );
  });

  it('rejects an envelope with a non-integer expiry as expired', async () => {
    const token = await sealEnvelope({ at_exp: NOW_SECONDS + 0.5 });

    await expectBadRequest(
      openAuthTransaction(session, token),
      'Transaction expired',
    );
  });

  it('rejects a token sealed with another key as an invalid transaction cookie', async () => {
    const token = await sealAuthTransaction(buildSession(9), transaction);

    await expectBadRequest(
      openAuthTransaction(session, token),
      'Invalid transaction cookie',
    );
  });

  it('rejects an envelope whose transaction is not JSON as an invalid transaction cookie', async () => {
    const token = await sealEnvelope({ at: 'not-json' });

    await expectBadRequest(
      openAuthTransaction(session, token),
      'Invalid transaction cookie',
    );
  });
});
