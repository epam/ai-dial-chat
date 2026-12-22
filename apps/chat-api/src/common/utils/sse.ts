/**
 * SSE comment written as the very first byte of every event stream.
 *
 * Firefox does not hand a streamed response to the `fetch()` caller until at
 * least one byte of the body has arrived — flushed headers alone are not
 * enough. Every SSE endpoint here flushes headers well before the first real
 * event exists (a completion waits on the model's first token;
 * `conversations/watch` and `client-channel/subscribe` wait on a DIAL Core
 * push that may never come), so without this comment Firefox leaves the
 * request pending: `fetch()` never resolves, the client-channel id never
 * arrives, and `useConversationStream` blocks on `waitForChannel` for its
 * full 20s timeout before the completion request is even sent.
 *
 * A comment line is inert for consumers — every SSE reader in this repo skips
 * lines that do not start with `data:`. Same fix as the pre-BFF app carried in
 * `pages/api/client-channels/subscribe.ts` ([#6500](https://github.com/epam/ai-dial-chat/issues/6500)).
 */
export const SSE_INIT_PAYLOAD = ': init\n\n';

/** Periodic no-op comment that keeps an idle event stream from being reaped. */
export const SSE_KEEPALIVE_PAYLOAD = ': keepalive\n\n';

/**
 * How long an upstream-relaying SSE handler (client-channel subscribe,
 * conversation watch) waits for `'drain'` after `res.write()` signals
 * backpressure before treating the connection as stalled and closing it —
 * the same as an explicit client disconnect.
 */
export const SSE_DRAIN_TIMEOUT_MS = 5000;

/** How {@link SseSink.waitForDrain} resolved. */
export enum SseDrainResult {
  /** The response emitted `'drain'`. */
  Drained = 'drained',
  /** The timeout elapsed first. */
  Timeout = 'timeout',
  /** The signal aborted: the connection closed or the upstream failed. */
  Aborted = 'aborted',
}

export interface SseWriteResult {
  /** False only when the response was already ended/detached. */
  written: boolean;
  /** True when `res.write()` returned `false` — the caller must wait for `'drain'` before writing more. */
  needsDrain: boolean;
}

const NEWLINE_BYTE = 0x0a;

/**
 * True when `chunk`'s last byte is `\n` — the only point where a handler may
 * interleave its own SSE comment into a relayed stream without splitting a line.
 */
export const endsWithNewline = (chunk: Uint8Array | string): boolean => {
  if (typeof chunk === 'string') return chunk.endsWith('\n');
  return chunk.length > 0 && chunk[chunk.length - 1] === NEWLINE_BYTE;
};

/**
 * The SSE transport a domain service writes through, so the service never
 * holds an Express response (`chat-api-code-conventions`). A controller
 * builds one from its `@Res()` with `createSseSink` from `http/index.ts`.
 * Every member maps one to one onto a Node response call.
 */
export interface SseSink {
  /** Sends the SSE headers and the init comment (`setHeader`, `flushHeaders`, `write`). */
  start(): void;
  /** Writes one chunk (`write`); a throw propagates. */
  write(chunk: Uint8Array | string): SseWriteResult;
  /** Waits for `'drain'`, the signal or the timeout. */
  waitForDrain(signal: AbortSignal, timeoutMs: number): Promise<SseDrainResult>;
  /** Calls `listener` when the connection closes (`'close'`); returns the unsubscribe. */
  onClose(listener: () => void): () => void;
  /**
   * Ends the response, or destroys it when the stream was interrupted so it
   * cannot look complete. A response already ended or destroyed is left alone.
   */
  finish(isInterrupted: boolean): void;
  /** Whether the response headers were already sent (`headersSent`). */
  readonly headersSent: boolean;
  /** Whether `end()` was called (`writableEnded`). */
  readonly isEnded: boolean;
  /** Whether the response was destroyed (`destroyed`), by the client closing or by `finish(true)`. */
  readonly isDestroyed: boolean;
  /** Bytes queued and not yet flushed to the socket (`writableLength`). */
  readonly bufferedBytes: number;
  /**
   * Terminates a response this handler still owns: `end()` first, then
   * `destroy()` if it has not flushed within `timeoutMs`. Never rejects.
   */
  release(timeoutMs?: number): Promise<SseReleaseOutcome>;
}

/**
 * Lifecycle of a downstream SSE response that relays backend-owned work
 * (`conversations/completions`, `conversations/completions/attach`). These
 * are deliberately distinct states rather than one "detached" boolean,
 * because the cleanup obligation differs: a response the client closed must
 * never be touched again, while a response that is merely slow is still open
 * and this handler owns terminating it. Conflating the two is what left a
 * slow client's response open with a megabyte buffered after the handler had
 * already returned.
 */
export enum SseResponseState {
  /** Writes are still going to the client. Ends normally when work finishes. */
  Streaming = 'streaming',
  /** `'close'` fired — Node already destroyed it; no write/end/destroy. */
  ClientClosed = 'client_closed',
  /** Over the buffered-bytes limit, or a write threw. Still open: release it. */
  BackpressureDetached = 'backpressure_detached',
  /** Ended normally once the relayed work finished. */
  Completed = 'completed',
}

/** How {@link SseSink.release} terminated a response. */
export enum SseReleaseOutcome {
  /** It was already finished or destroyed; nothing was touched. */
  AlreadyTerminal = 'already-terminal',
  /** `res.end()` flushed and `'finish'`/`'close'` arrived inside the bound. */
  Ended = 'ended',
  /** The bound elapsed without flushing, so the socket was destroyed. */
  Destroyed = 'destroyed',
}

/**
 * How long {@link SseSink.release} waits for a gracefully ended response
 * to actually flush before destroying it.
 *
 * `res.end()` alone does not reclaim what is already queued: on a real
 * `http.ServerResponse` whose peer has stopped reading it sets
 * `writableEnded` but leaves `writableFinished` false and `writableLength`
 * unchanged indefinitely, because `'finish'` only fires once the queue
 * drains. Only `destroy()` releases those bytes. So the bound is what makes
 * termination actually happen, not a defensive extra.
 *
 * 15s is long enough for a genuinely slow-but-progressing client to flush the
 * ~1 MiB the buffered-bytes limits allow (≈560 kbit/s sustained — below that
 * a streaming chat is unusable anyway) and short enough to bound retention.
 * Same order as {@link SSE_KEEPALIVE_INTERVAL_MS} in the conversation
 * controller, and an internal safety bound rather than an operator setting.
 */
export const SSE_RELEASE_TIMEOUT_MS = 15_000;
