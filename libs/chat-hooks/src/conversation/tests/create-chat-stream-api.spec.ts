import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CsrfRefreshOutcome } from '../../api-transport/csrf-replay';
import {
  type ChatStreamCsrfRecovery,
  createChatStreamApi,
  DEFAULT_DEPLOYMENT_UNAVAILABLE_MESSAGE,
  DEFAULT_GENERATION_CONFLICT_MESSAGE,
  DeploymentUnavailableError,
  GenerationConflictError,
  GenerationPersistenceError,
  StopCompletionError,
  StreamInterruptedError,
  StreamUpstreamError,
} from '../create-chat-stream-api';

let csrfToken: string | null = null;
const getCsrfToken = () => csrfToken;
const setCsrfToken = (token: string | null) => {
  csrfToken = token;
};

describe('createChatStreamApi', () => {
  const fetchMock = vi.fn();
  let getTimezone: () => string | undefined;
  let getLanguage: () => string | undefined;
  let getBudget: () => string | null;

  const makeApi = () =>
    createChatStreamApi({
      getCsrfToken,
      setCsrfToken,
      completionsBasePath: '/api/v1/conversations',
      getTimezone: () => getTimezone(),
      getLanguage: () => getLanguage(),
      getBudget: () => getBudget(),
      fetchImpl: fetchMock,
    });

  beforeEach(() => {
    fetchMock.mockReset();
    csrfToken = null;
    getTimezone = () => undefined;
    getLanguage = () => undefined;
    getBudget = () => null;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws when stopCompletion receives a non-OK response', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    const { stopCompletion } = makeApi();

    await expect(
      stopCompletion({
        generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
        path: 'gpt-4o__Hello__uuid',
      }),
    ).rejects.toThrow('stopCompletion failed: 500');
  });

  it('exposes the HTTP status on the error a rejected stop throws', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));
    const { stopCompletion } = makeApi();

    const error = await stopCompletion({
      generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
      path: 'gpt-4o__Hello__uuid',
    }).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(StopCompletionError);
    expect((error as StopCompletionError).status).toBe(404);
  });

  it('sends the stop request body to the completion stop endpoint', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const { stopCompletion } = makeApi();

    await stopCompletion({
      generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
      path: 'gpt-4o__Hello__uuid',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/conversations/completions/stop',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({
          generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
          path: 'gpt-4o__Hello__uuid',
        }),
      }),
    );
  });

  const emptyStream = (): ReadableStream<Uint8Array> =>
    new ReadableStream({
      start(controller) {
        controller.close();
      },
    });

  const completeStreamRequest = (): Promise<void> =>
    new Promise<void>((resolve) => {
      const { streamCompletion } = makeApi();
      streamCompletion('gpt-4o__Hello__uuid', 'hello', 'gpt-4o', {
        onChunk: vi.fn(),
        onComplete: resolve,
        onError: () => resolve(),
      });
    });

  const failStreamRequest = (): Promise<Error> =>
    new Promise<Error>((resolve) => {
      const { streamCompletion } = makeApi();
      streamCompletion('gpt-4o__Hello__uuid', 'hello', 'gpt-4o', {
        onChunk: vi.fn(),
        onComplete: () => resolve(new Error('completed unexpectedly')),
        onError: resolve,
      });
    });

  /*
   * A second browser tab submitting into a conversation that is already
   * generating gets a 409 from the completion endpoint ([#8688](https://github.com/epam/ai-dial-chat/issues/8688)).
   */
  it('reports a 409 completion response as a GenerationConflictError', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 409 }));

    const error = await failStreamRequest();

    expect(error).toBeInstanceOf(GenerationConflictError);
    expect(error.message).toBe(DEFAULT_GENERATION_CONFLICT_MESSAGE);
  });

  /*
   * An agent that was unpublished or deleted makes the backend answer the
   * completion with 404.
   */
  it('reports a 404 completion response as a DeploymentUnavailableError', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }));

    const error = await failStreamRequest();

    expect(error).toBeInstanceOf(DeploymentUnavailableError);
    expect(error.message).toBe(DEFAULT_DEPLOYMENT_UNAVAILABLE_MESSAGE);
  });

  /* The CSRF guard answers 403 too, so it must not read as an unavailable agent. */
  it('keeps a 403 completion response a generic failure', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 403 }));

    const error = await failStreamRequest();

    expect(error).not.toBeInstanceOf(DeploymentUnavailableError);
    expect(error.message).toBe('Stream request failed with status 403');
  });

  describe('stale CSRF token recovery', () => {
    const invalidCsrfBody = JSON.stringify({
      code: 'CSRF_INVALID',
      error: 'Forbidden',
      message: 'Invalid CSRF token',
      statusCode: 403,
    });
    const invalidCsrfResponse = () =>
      new Response(invalidCsrfBody, { status: 403 });
    const okStreamResponse = () => new Response(emptyStream(), { status: 200 });

    const refreshCsrfToken = vi.fn();
    const notifyUnauthorized = vi.fn();
    const createUnauthorizedError = (url: string) =>
      Object.assign(new Error(`Unauthorized: ${url}`), {
        status: 401 as const,
        url,
      });

    const makeRecoveringApi = () =>
      createChatStreamApi({
        getCsrfToken,
        setCsrfToken,
        completionsBasePath: '/api/v1/conversations',
        fetchImpl: fetchMock,
        csrfRecovery: {
          refreshCsrfToken,
          isInvalidCsrfErrorBody: (body) => body.includes('CSRF_INVALID'),
          notifyUnauthorized,
          createUnauthorizedError,
        },
      });

    const runStream = (
      overrides: { signal?: AbortSignal } = {},
    ): Promise<{ error?: Error; completed: boolean }> =>
      new Promise((resolve) => {
        makeRecoveringApi().streamCompletion(
          'gpt-4o__Hello__uuid',
          'hello',
          'gpt-4o',
          {
            onChunk: vi.fn(),
            onComplete: () => resolve({ completed: true }),
            onError: (error) => resolve({ error, completed: false }),
            ...overrides,
          },
          undefined,
          'generation-1',
        );
      });

    const sentToken = (callIndex: number): string | undefined =>
      (
        fetchMock.mock.calls[callIndex][1] as {
          headers: Record<string, string>;
        }
      ).headers['X-CSRF-Token'];

    beforeEach(() => {
      refreshCsrfToken.mockReset();
      notifyUnauthorized.mockReset();
      csrfToken = 'stale';
    });

    it('refreshes the token and replays the completion once with it', async () => {
      refreshCsrfToken.mockResolvedValue({ status: 'ok', token: 'fresh' });
      fetchMock
        .mockResolvedValueOnce(invalidCsrfResponse())
        .mockResolvedValueOnce(okStreamResponse());

      const result = await runStream();

      expect(result.completed).toBe(true);
      expect(refreshCsrfToken).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sentToken(0)).toBe('stale');
      expect(sentToken(1)).toBe('fresh');
      expect(fetchMock.mock.calls[1][1].body).toBe(
        fetchMock.mock.calls[0][1].body,
      );
    });

    it('reuses a token a concurrent request already refreshed', async () => {
      fetchMock
        .mockImplementationOnce(async () => {
          csrfToken = 'rotated-elsewhere';
          return invalidCsrfResponse();
        })
        .mockResolvedValueOnce(okStreamResponse());

      const result = await runStream();

      expect(result.completed).toBe(true);
      expect(refreshCsrfToken).not.toHaveBeenCalled();
      expect(sentToken(1)).toBe('rotated-elsewhere');
    });

    it('signs out instead of replaying again when the refreshed token is still rejected', async () => {
      refreshCsrfToken.mockResolvedValue({ status: 'ok', token: 'fresh' });
      fetchMock.mockImplementation(async () => invalidCsrfResponse());

      const result = await runStream();

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(refreshCsrfToken).toHaveBeenCalledOnce();
      expect(notifyUnauthorized).toHaveBeenCalledWith(
        '/api/v1/conversations/completions',
      );
      expect((result.error as Error & { status?: number }).status).toBe(401);
    });

    it('signs out when the replayed request is answered 401', async () => {
      refreshCsrfToken.mockResolvedValue({ status: 'ok', token: 'fresh' });
      fetchMock
        .mockResolvedValueOnce(invalidCsrfResponse())
        .mockResolvedValueOnce(new Response(null, { status: 401 }));

      const result = await runStream();

      expect(notifyUnauthorized).toHaveBeenCalledOnce();
      expect((result.error as Error & { status?: number }).status).toBe(401);
    });

    it('does not replay a 403 that is not an invalid-CSRF answer', async () => {
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify({ message: 'Origin check failed' }), {
          status: 403,
        }),
      );

      const result = await runStream();

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(refreshCsrfToken).not.toHaveBeenCalled();
      expect(result.error?.message).toBe(
        'Stream request failed with status 403',
      );
    });

    it('reports the original failure when the token cannot be refreshed', async () => {
      refreshCsrfToken.mockResolvedValue({ status: 'failed' });
      fetchMock.mockResolvedValue(invalidCsrfResponse());

      const result = await runStream();

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(result.error?.message).toBe(
        'Stream request failed with status 403',
      );
    });

    it('signals sign-in and reports an unauthorized error when the session is gone', async () => {
      refreshCsrfToken.mockResolvedValue({ status: 'unauthorized' });
      fetchMock.mockResolvedValue(invalidCsrfResponse());

      const result = await runStream();

      expect(notifyUnauthorized).toHaveBeenCalledWith(
        '/api/v1/conversations/completions',
      );
      expect(result.error).not.toBeInstanceOf(StreamInterruptedError);
      expect((result.error as Error & { status?: number }).status).toBe(401);
    });

    it.each([
      { status: 'ok', token: 'fresh' },
      { status: 'failed' },
      { status: 'unauthorized' },
    ])(
      'reports nothing when the caller aborts while the token refresh ends $status',
      async (outcome) => {
        const abort = new AbortController();
        refreshCsrfToken.mockImplementation(async () => {
          abort.abort();
          return outcome;
        });
        fetchMock.mockImplementation(
          async (_url: string, init: RequestInit) => {
            if (init.signal?.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            return invalidCsrfResponse();
          },
        );
        const onError = vi.fn();
        const onComplete = vi.fn();

        makeRecoveringApi().streamCompletion(
          'gpt-4o__Hello__uuid',
          'hello',
          'gpt-4o',
          { onChunk: vi.fn(), onComplete, onError, signal: abort.signal },
        );
        await vi.waitFor(() => expect(refreshCsrfToken).toHaveBeenCalledOnce());
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(onError).not.toHaveBeenCalled();
        expect(onComplete).not.toHaveBeenCalled();
      },
    );

    it('reports nothing when the caller aborts before the rejected response is handled', async () => {
      const abort = new AbortController();
      refreshCsrfToken.mockResolvedValue({ status: 'failed' });
      fetchMock.mockImplementation(async () => {
        abort.abort();
        return invalidCsrfResponse();
      });
      const onError = vi.fn();

      makeRecoveringApi().streamCompletion(
        'gpt-4o__Hello__uuid',
        'hello',
        'gpt-4o',
        {
          onChunk: vi.fn(),
          onComplete: vi.fn(),
          onError,
          signal: abort.signal,
        },
      );
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(onError).not.toHaveBeenCalled();
    });

    it('signs out when the first attempt is answered 401', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

      const result = await runStream();

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(refreshCsrfToken).not.toHaveBeenCalled();
      expect(notifyUnauthorized).toHaveBeenCalledWith(
        '/api/v1/conversations/completions',
      );
      expect(result.error).not.toBeInstanceOf(StreamInterruptedError);
      expect((result.error as Error & { status?: number }).status).toBe(401);
    });

    it('rejects a stop request with the unauthorized error when the first attempt is answered 401', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

      const error = await makeRecoveringApi()
        .stopCompletion({
          generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
          path: 'gpt-4o__Hello__uuid',
        })
        .catch((err: unknown) => err);

      expect(error).not.toBeInstanceOf(StopCompletionError);
      expect((error as Error & { status?: number }).status).toBe(401);
      expect(notifyUnauthorized).toHaveBeenCalledWith(
        '/api/v1/conversations/completions/stop',
      );
    });

    it('keeps a 401 completion a generic failure when no recovery is configured', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 401 }));

      const error = await failStreamRequest();

      expect(error.message).toBe('Stream request failed with status 401');
    });

    it('replays a stop request once with the refreshed token', async () => {
      refreshCsrfToken.mockResolvedValue({ status: 'ok', token: 'fresh' });
      fetchMock
        .mockResolvedValueOnce(invalidCsrfResponse())
        .mockResolvedValueOnce(new Response(null, { status: 204 }));

      await makeRecoveringApi().stopCompletion({
        generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
        path: 'gpt-4o__Hello__uuid',
      });

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sentToken(1)).toBe('fresh');
    });

    it('rejects a stop request with the unauthorized error when the session is gone', async () => {
      refreshCsrfToken.mockResolvedValue({ status: 'unauthorized' });
      fetchMock.mockResolvedValue(invalidCsrfResponse());

      const error = await makeRecoveringApi()
        .stopCompletion({
          generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
          path: 'gpt-4o__Hello__uuid',
        })
        .catch((err: unknown) => err);

      expect(error).not.toBeInstanceOf(StopCompletionError);
      expect((error as Error & { status?: number }).status).toBe(401);
      expect(notifyUnauthorized).toHaveBeenCalledWith(
        '/api/v1/conversations/completions/stop',
      );
    });

    it('keeps a 403 completion a generic failure when no recovery is configured', async () => {
      fetchMock.mockResolvedValue(invalidCsrfResponse());

      const error = await failStreamRequest();

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(error.message).toBe('Stream request failed with status 403');
    });

    describe('with a class-based recovery dependency', () => {
      /* Prototype methods that read `this`: a spread copy would drop them and their receiver. */
      class ClassRecovery implements ChatStreamCsrfRecovery {
        readonly unauthorizedUrls: string[] = [];

        constructor(private readonly outcome: CsrfRefreshOutcome) {}

        async refreshCsrfToken(): Promise<CsrfRefreshOutcome> {
          return this.outcome;
        }

        isInvalidCsrfErrorBody(body: string): boolean {
          return body.includes('CSRF_INVALID');
        }

        notifyUnauthorized(url: string): void {
          this.unauthorizedUrls.push(url);
        }

        createUnauthorizedError(url: string) {
          return createUnauthorizedError(url);
        }
      }

      const stopWith = (recovery: ClassRecovery) =>
        createChatStreamApi({
          getCsrfToken,
          setCsrfToken,
          completionsBasePath: '/api/v1/conversations',
          fetchImpl: fetchMock,
          csrfRecovery: recovery,
        }).stopCompletion({
          generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
          path: 'gpt-4o__Hello__uuid',
        });

      it('refreshes and replays a stop request through its prototype methods', async () => {
        fetchMock
          .mockResolvedValueOnce(invalidCsrfResponse())
          .mockResolvedValueOnce(new Response(null, { status: 204 }));

        await stopWith(new ClassRecovery({ status: 'ok', token: 'fresh' }));

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(sentToken(1)).toBe('fresh');
      });

      it('signs out on the instance itself when the session is gone', async () => {
        fetchMock.mockResolvedValue(invalidCsrfResponse());
        const recovery = new ClassRecovery({ status: 'unauthorized' });

        const error = await stopWith(recovery).catch((err: unknown) => err);

        expect((error as Error & { status?: number }).status).toBe(401);
        expect(recovery.unauthorizedUrls).toEqual([
          '/api/v1/conversations/completions/stop',
        ]);
      });
    });
  });

  it('reports persistence failure after upstream DONE without completing successfully or exposing raw error text', async () => {
    const encoder = new TextEncoder();
    fetchMock.mockResolvedValue(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: [DONE]\n\ndata: {"error":{"type":"conversation_save_failed","message":"private upstream detail"}}\n\n',
              ),
            );
            controller.close();
          },
        }),
      ),
    );
    const error = await failStreamRequest();
    expect(error).toBeInstanceOf(GenerationPersistenceError);
    expect(error.message).not.toContain('private upstream detail');
  });

  it.each([
    ['a numeric status', '"status":401', 401],
    ['no status', '', undefined],
    ['a non-numeric status', '"status":"401"', undefined],
  ])(
    'exposes the rejected write status of a persistence failure carrying %s',
    async (_label, statusField, expectedStatus) => {
      const encoder = new TextEncoder();
      const extra = statusField ? `,${statusField}` : '';
      fetchMock.mockResolvedValue(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: {"error":{"type":"conversation_save_failed","message":"saved failed"${extra}}}\n\n`,
                ),
              );
              controller.close();
            },
          }),
        ),
      );

      const error = await failStreamRequest();

      expect(error).toBeInstanceOf(GenerationPersistenceError);
      expect((error as GenerationPersistenceError).status).toBe(expectedStatus);
    },
  );

  it('reports any other non-OK completion response as a plain transport error', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 502 }));

    const error = await failStreamRequest();

    expect(error).not.toBeInstanceOf(GenerationConflictError);
    expect(error.message).toBe('Stream request failed with status 502');
  });

  const streamOf = (body: string): ReadableStream<Uint8Array> =>
    new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(body));
        controller.close();
      },
    });

  it('reports an in-band DIAL Core error chunk as a StreamUpstreamError', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        streamOf('data: {"error":{"message":"Model overloaded"}}\n\n'),
        { status: 200 },
      ),
    );

    const error = await failStreamRequest();

    expect(error).toBeInstanceOf(StreamUpstreamError);
    expect(error.message).toBe('Model overloaded');
  });

  it('reports the display_message of an in-band DIAL Core error chunk over its raw message', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        streamOf(
          `data: ${JSON.stringify({
            error: {
              message:
                "Error code: 429 - {'error': {'message': 'Hit token rate limit.'}}",
              display_message:
                "You've exceeded your weekly token limit. Please try again in 4 days 16 hours",
              type: 'rate_limit_exceeded',
            },
          })}\n\n`,
        ),
        { status: 200 },
      ),
    );

    const error = await failStreamRequest();

    expect(error).toBeInstanceOf(StreamUpstreamError);
    expect(error.message).toBe(
      "You've exceeded your weekly token limit. Please try again in 4 days 16 hours",
    );
  });

  it('reports the persistence failure that follows an in-band error, with its terminal marker', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        streamOf(
          'data: {"error":{"message":"Rate limit exceeded"}}\n\n' +
            'data: [DONE]\n\n' +
            'data: {"error":{"type":"conversation_save_failed","message":"saved failed","status":401,"streamErrorMessage":"Rate limit exceeded"}}\n\n',
        ),
        { status: 200 },
      ),
    );

    const error = await failStreamRequest();

    expect(error).toBeInstanceOf(GenerationPersistenceError);
    expect((error as GenerationPersistenceError).status).toBe(401);
    expect((error as GenerationPersistenceError).terminalMarker).toEqual({
      streamErrorMessage: 'Rate limit exceeded',
    });
  });

  it('reports an in-band error once, and ignores chunks after it', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        streamOf(
          'data: {"error":{"message":"Model overloaded"}}\n\n' +
            'data: {"choices":[{"delta":{"content":"late"}}]}\n\n' +
            'data: {"error":{"message":"Second failure"}}\n\n',
        ),
        { status: 200 },
      ),
    );
    const onChunk = vi.fn();
    const onError = vi.fn();

    await new Promise<void>((resolve) => {
      makeApi().streamCompletion('gpt-4o__Hello__uuid', 'hello', 'gpt-4o', {
        onChunk,
        onComplete: () => resolve(),
        onError: (error) => {
          onError(error);
          resolve();
        },
      });
    });

    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0][0].message).toBe('Model overloaded');
    expect(onChunk).not.toHaveBeenCalled();
  });

  it('reports a stopped answer marker on a persistence failure', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        streamOf(
          'data: {"error":{"type":"conversation_save_failed","message":"saved failed","status":401,"wasStoppedByUser":true}}\n\n',
        ),
        { status: 200 },
      ),
    );

    const error = await failStreamRequest();

    expect((error as GenerationPersistenceError).terminalMarker).toEqual({
      wasStoppedByUser: true,
    });
  });

  describe('non-network transport failures stay untagged', () => {
    const expectUntagged = (error: Error) => {
      expect(error).not.toBeInstanceOf(StreamUpstreamError);
      expect(error).not.toBeInstanceOf(GenerationConflictError);
      expect(error).not.toBeInstanceOf(StreamInterruptedError);
    };

    it('leaves a 502 response untagged', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 502 }));

      expectUntagged(await failStreamRequest());
    });

    it('leaves a missing response body untagged', async () => {
      fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

      const error = await failStreamRequest();

      expectUntagged(error);
      expect(error.message).toBe('No response body');
    });
  });

  describe('network failures are reported as interruptions', () => {
    it('reports a rejected fetch as a StreamInterruptedError carrying the cause', async () => {
      const cause = new TypeError('Failed to fetch');
      fetchMock.mockRejectedValue(cause);

      const error = await failStreamRequest();

      expect(error).toBeInstanceOf(StreamInterruptedError);
      expect(error.cause).toBe(cause);
    });

    it('reports a stream that breaks mid-read as a StreamInterruptedError carrying the cause', async () => {
      const cause = new TypeError('network error');
      fetchMock.mockResolvedValue(
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.error(cause);
            },
          }),
          { status: 200 },
        ),
      );

      const error = await failStreamRequest();

      expect(error).toBeInstanceOf(StreamInterruptedError);
      expect(error.cause).toBe(cause);
    });

    it('reports nothing when the caller aborts the stream', async () => {
      const abort = new AbortController();
      const onError = vi.fn();
      const onComplete = vi.fn();
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      );

      makeApi().streamCompletion('gpt-4o__Hello__uuid', 'hello', 'gpt-4o', {
        onChunk: vi.fn(),
        onComplete,
        onError,
        signal: abort.signal,
      });
      abort.abort();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(onError).not.toHaveBeenCalled();
      expect(onComplete).not.toHaveBeenCalled();
    });
  });

  describe('idle watchdog', () => {
    const IDLE_TIMEOUT_MS = 45_000;
    const encoder = new TextEncoder();

    /** A 2xx stream the test feeds by hand; it never ends on its own. */
    const openControlledStream = () => {
      let streamController!: ReadableStreamDefaultController<Uint8Array>;
      fetchMock.mockResolvedValue(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              streamController = controller;
            },
          }),
          { status: 200 },
        ),
      );
      const onChunk = vi.fn();
      const onComplete = vi.fn();
      const onError = vi.fn();
      makeApi().streamCompletion('gpt-4o__Hello__uuid', 'hello', 'gpt-4o', {
        onChunk,
        onComplete,
        onError,
      });
      return {
        onChunk,
        onComplete,
        onError,
        push: (text: string) => streamController.enqueue(encoder.encode(text)),
        end: () => streamController.close(),
      };
    };

    const setVisibility = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    };

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
      Reflect.deleteProperty(document, 'visibilityState');
    });

    it('reports a StreamInterruptedError once no byte has arrived for the idle timeout', async () => {
      const stream = openControlledStream();
      await vi.advanceTimersByTimeAsync(0);
      stream.push('data: {"choices":[]}\n\n');
      await vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS - 1);
      expect(stream.onError).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS);

      expect(stream.onError).toHaveBeenCalledOnce();
      expect(stream.onError.mock.calls[0][0]).toBeInstanceOf(
        StreamInterruptedError,
      );
      expect(stream.onComplete).not.toHaveBeenCalled();
    });

    it('stays open while keepalive comments keep arriving', async () => {
      const stream = openControlledStream();
      await vi.advanceTimersByTimeAsync(0);
      for (let tick = 0; tick < 12; tick += 1) {
        stream.push(': keepalive\n\n');
        await vi.advanceTimersByTimeAsync(15_000);
      }

      expect(stream.onError).not.toHaveBeenCalled();
      expect(stream.onChunk).not.toHaveBeenCalled();
    });

    it('detects a stall immediately when the page becomes visible past the deadline', async () => {
      const stream = openControlledStream();
      await vi.advanceTimersByTimeAsync(0);
      /* Timers do not run while the device sleeps; only the wall clock moves. */
      vi.setSystemTime(Date.now() + IDLE_TIMEOUT_MS * 4);

      setVisibility('visible');

      expect(stream.onError).toHaveBeenCalledOnce();
      expect(stream.onError.mock.calls[0][0]).toBeInstanceOf(
        StreamInterruptedError,
      );
    });

    it('detects a stall immediately when the network comes back past the deadline', async () => {
      const stream = openControlledStream();
      await vi.advanceTimersByTimeAsync(0);
      vi.setSystemTime(Date.now() + IDLE_TIMEOUT_MS * 2);

      window.dispatchEvent(new Event('online'));

      expect(stream.onError).toHaveBeenCalledOnce();
    });

    it('keeps a healthy stream open when the page becomes visible before the deadline', async () => {
      const stream = openControlledStream();
      await vi.advanceTimersByTimeAsync(0);
      stream.push('data: {"choices":[]}\n\n');
      await vi.advanceTimersByTimeAsync(10_000);

      setVisibility('visible');
      window.dispatchEvent(new Event('online'));

      expect(stream.onError).not.toHaveBeenCalled();
    });

    it('delivers nothing read after the watchdog fired', async () => {
      const stream = openControlledStream();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS);
      expect(stream.onError).toHaveBeenCalledOnce();

      await vi.advanceTimersByTimeAsync(0);

      expect(stream.onChunk).not.toHaveBeenCalled();
      expect(stream.onComplete).not.toHaveBeenCalled();
    });

    it('releases its listeners and timer once the stream completes', async () => {
      const removeDocumentListener = vi.spyOn(document, 'removeEventListener');
      const removeWindowListener = vi.spyOn(window, 'removeEventListener');
      const stream = openControlledStream();
      await vi.advanceTimersByTimeAsync(0);

      stream.end();
      await vi.advanceTimersByTimeAsync(0);

      expect(stream.onComplete).toHaveBeenCalledOnce();
      expect(removeDocumentListener).toHaveBeenCalledWith(
        'visibilitychange',
        expect.any(Function),
      );
      expect(removeWindowListener).toHaveBeenCalledWith(
        'online',
        expect.any(Function),
      );
      expect(removeWindowListener).toHaveBeenCalledWith(
        'pageshow',
        expect.any(Function),
      );
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(IDLE_TIMEOUT_MS * 2);
      expect(stream.onError).not.toHaveBeenCalled();
    });

    it('honours a host-supplied idle timeout', async () => {
      fetchMock.mockResolvedValue(
        new Response(new ReadableStream<Uint8Array>(), { status: 200 }),
      );
      const onError = vi.fn();
      createChatStreamApi({
        getCsrfToken,
        setCsrfToken,
        completionsBasePath: '/api/v1/conversations',
        fetchImpl: fetchMock,
        idleTimeoutMs: 5_000,
      }).streamCompletion('gpt-4o__Hello__uuid', 'hello', 'gpt-4o', {
        onChunk: vi.fn(),
        onComplete: vi.fn(),
        onError,
      });
      await vi.advanceTimersByTimeAsync(5_000);

      expect(onError).toHaveBeenCalledOnce();
    });
  });

  it('sends the current browser timezone with each completion request', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    const timezones = ['Europe/Warsaw', 'Asia/Tokyo'];
    let call = 0;
    getTimezone = () => timezones[call++];

    await completeStreamRequest();
    await completeStreamRequest();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/conversations/completions',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-Timezone': 'Europe/Warsaw',
        }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/conversations/completions',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Timezone': 'Asia/Tokyo' }),
      }),
    );
  });

  it('omits the timezone header when browser detection has no value', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );

    await completeStreamRequest();

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(request.headers).has('X-Timezone')).toBe(false);
  });

  it('sends the current UI language with each completion request', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    const languages = ['en', 'uk'];
    let call = 0;
    getLanguage = () => languages[call++];

    await completeStreamRequest();
    await completeStreamRequest();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/conversations/completions',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Lang': 'en' }),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/conversations/completions',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Lang': 'uk' }),
      }),
    );
  });

  it('omits the language header when the resolver has no value', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );

    await completeStreamRequest();

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(request.headers).has('X-Lang')).toBe(false);
  });

  it('reads the picked package when each request starts', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(emptyStream(), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
    );
    const picks = ['PRJ/team-a', 'ORG/personal'];
    let call = 0;
    getBudget = () => picks[call++];

    await completeStreamRequest();
    await completeStreamRequest();

    const headersOf = (index: number) =>
      new Headers((fetchMock.mock.calls[index]?.[1] as RequestInit).headers);
    expect(headersOf(0).get('X-DIAL-BUDGET')).toBe('PRJ/team-a');
    expect(headersOf(1).get('X-DIAL-BUDGET')).toBe('ORG/personal');
  });

  it('omits the budget header when nothing is picked', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );

    await completeStreamRequest();

    const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(request.headers).has('X-DIAL-BUDGET')).toBe(false);
  });

  it('preserves CSRF and request body behavior when adding the timezone', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    setCsrfToken('csrf-token');
    getTimezone = () => 'America/New_York';

    await completeStreamRequest();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/conversations/completions',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-CSRF-Token': 'csrf-token',
          'X-Timezone': 'America/New_York',
        }),
        body: expect.stringContaining('"model":"gpt-4o"'),
      }),
    );
  });

  it('includes clientChannelId in the completion body when provided', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    const { streamCompletion } = makeApi();

    await new Promise<void>((resolve) => {
      streamCompletion(
        'gpt-4o__Hello__uuid',
        'hello',
        'gpt-4o',
        { onChunk: vi.fn(), onComplete: resolve, onError: () => resolve() },
        undefined,
        'gen-id',
        undefined,
        undefined,
        'channel-123',
      );
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/conversations/completions',
      expect.objectContaining({
        body: expect.stringContaining('"clientChannelId":"channel-123"'),
      }),
    );
  });

  it('omits clientChannelId from the completion body when not provided', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    const { streamCompletion } = makeApi();

    await new Promise<void>((resolve) => {
      streamCompletion(
        'gpt-4o__Hello__uuid',
        'hello',
        'gpt-4o',
        { onChunk: vi.fn(), onComplete: resolve, onError: () => resolve() },
        undefined,
        'gen-id',
      );
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/conversations/completions',
      expect.objectContaining({
        body: expect.not.stringContaining('clientChannelId'),
      }),
    );
  });
});
