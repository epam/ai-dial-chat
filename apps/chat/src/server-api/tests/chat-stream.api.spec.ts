import { getBrowserTimezone } from '@epam/ai-dial-chat-hooks/utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../base';
import { setSelectedBudget } from '../budget-header';
import { stopCompletion, streamCompletion } from '../chat-stream.api';

vi.mock('@epam/ai-dial-chat-hooks/utils', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-hooks/utils')>();
  return {
    ...actual,
    getBrowserTimezone: vi.fn(() => undefined),
  };
});

describe('chat-stream api', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    vi.mocked(getBrowserTimezone).mockReset();
    vi.mocked(getBrowserTimezone).mockReturnValue(undefined);
    setCsrfToken(null);
    setSelectedBudget(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the stop request body to the completion stop endpoint', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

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
      streamCompletion('gpt-4o__Hello__uuid', 'hello', 'gpt-4o', {
        onChunk: vi.fn(),
        onComplete: resolve,
        onError: () => resolve(),
      });
    });

  it('sends the current browser timezone with each completion request', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    vi.mocked(getBrowserTimezone)
      .mockReturnValueOnce('Europe/Warsaw')
      .mockReturnValueOnce('Asia/Tokyo');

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
    expect(getBrowserTimezone).toHaveBeenCalledTimes(2);
  });

  it('sends the picked package on a completion, and not on stop', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(emptyStream(), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
    );
    setSelectedBudget('PRJ/team-a');

    await completeStreamRequest();
    await stopCompletion({
      generationId: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
      path: 'gpt-4o__Hello__uuid',
    });

    const headersOf = (index: number) =>
      new Headers((fetchMock.mock.calls[index]?.[1] as RequestInit).headers);
    expect(headersOf(0).get('X-DIAL-BUDGET')).toBe('PRJ/team-a');
    expect(headersOf(1).has('X-DIAL-BUDGET')).toBe(false);
  });

  it('preserves CSRF and request body behavior when adding the timezone', async () => {
    fetchMock.mockResolvedValue(
      new Response(emptyStream(), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    setCsrfToken('csrf-token');
    vi.mocked(getBrowserTimezone).mockReturnValue('America/New_York');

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

  it('refreshes a stale CSRF token through the auth endpoint and replays the completion', async () => {
    setCsrfToken('stale-token');
    fetchMock.mockImplementation(
      async (url: string, init?: { headers?: Record<string, string> }) => {
        if (url === '/api/v1/auth/me') {
          return new Response('{}', {
            status: 200,
            headers: { 'x-csrf-token': 'fresh-token' },
          });
        }
        if (init?.headers?.['X-CSRF-Token'] === 'stale-token') {
          return new Response(
            JSON.stringify({ code: 'CSRF_INVALID', statusCode: 403 }),
            { status: 403 },
          );
        }
        return new Response(emptyStream(), { status: 200 });
      },
    );

    await completeStreamRequest();

    const completionCalls = fetchMock.mock.calls.filter(
      ([url]) => url === '/api/v1/conversations/completions',
    );
    expect(completionCalls).toHaveLength(2);
    expect(completionCalls[1][1].headers['X-CSRF-Token']).toBe('fresh-token');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/me',
      expect.objectContaining({ method: 'GET' }),
    );
  });
});
