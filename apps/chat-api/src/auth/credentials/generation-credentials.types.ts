/**
 * The DIAL Core credential a long-running generation uses for its storage calls
 * (`generation-credential-freshness`). The start token stays the credential of the
 * upstream completion request; every later storage call asks for the freshest one.
 */
export interface GenerationCredentials {
  /** Token of the request that started the generation; used for the upstream completion request. */
  readonly initialToken: string;
  /** Whether `waitForFresh` can ever resolve with a token (a cookie session). */
  readonly canWait: boolean;
  /** The freshest unexpired token known for the session, falling back to the start token. */
  current(): Promise<string>;
  /** A known token that expires later than `rejected`, or `undefined`. */
  fresherThan(rejected: string): Promise<string | undefined>;
  /**
   * Resolves with the first token offered for the session that expires later than
   * `rejected`; `undefined` at `deadlineMs` (epoch milliseconds), on abort, or when the
   * source cannot wait.
   */
  waitForFresh(
    rejected: string,
    deadlineMs: number,
    signal: AbortSignal,
  ): Promise<string | undefined>;
  /** A new handle on the same credentials, kept until its own `release`. */
  retain(): GenerationCredentials;
  /** Drops this handle; the session's known token is forgotten after the last one. Idempotent. */
  release(): void;
}
