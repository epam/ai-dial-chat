import { randomUUID } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import type { SessionService } from '../session/session.service';

/**
 * The OIDC login transaction `GET /auth/login/:providerId` encrypts into the
 * transaction cookie (as the `at` field of a short-lived session payload) and
 * `AuthCallbackService` reads back on the callback.
 */
export interface AuthTransaction {
  state: string;
  nonce: string;
  codeVerifier: string;
  providerId: string;
  callbackUrl: string;
  /** A transaction that recorded none started on `AUTH_CALLBACK_BASE_URL`. */
  redirectUri?: string;
}

/** How long a login transaction, and the cookie carrying it, stays valid. */
export const AUTH_TRANSACTION_TTL_SECONDS = 600;

/**
 * Encrypts a login transaction into the transaction cookie value: a session
 * envelope with no session data whose `at` carries the transaction and whose
 * `at_exp` ends its validity. The only writer of that envelope.
 */
export const sealAuthTransaction = (
  session: Pick<SessionService, 'encrypt'>,
  transaction: AuthTransaction,
): Promise<string> => {
  const now = Math.floor(Date.now() / 1000);
  return session.encrypt({
    v: 2,
    sid: randomUUID(),
    providerId: transaction.providerId,
    sub: '',
    at: JSON.stringify(transaction),
    rt: '',
    at_exp: now + AUTH_TRANSACTION_TTL_SECONDS,
    session_exp: now + AUTH_TRANSACTION_TTL_SECONDS,
    iat: now,
    csrf: randomUUID(),
    claims: {},
    bucket: '',
  });
};

/**
 * Decrypts a transaction cookie value back into its login transaction. The
 * only reader of the envelope `sealAuthTransaction` writes. Throws `400
 * Transaction expired` for a past or non-integer expiry and `400 Invalid
 * transaction cookie` for anything that does not decrypt or parse.
 */
export const openAuthTransaction = async (
  session: Pick<SessionService, 'decrypt'>,
  token: string,
): Promise<AuthTransaction> => {
  try {
    const txPayload = await session.decrypt(token);
    if (
      !Number.isSafeInteger(txPayload.at_exp) ||
      txPayload.at_exp <= Math.floor(Date.now() / 1000)
    ) {
      throw new BadRequestException('Transaction expired');
    }
    return JSON.parse(txPayload.at) as AuthTransaction;
  } catch (err) {
    if (err instanceof BadRequestException) throw err;
    throw new BadRequestException('Invalid transaction cookie');
  }
};
