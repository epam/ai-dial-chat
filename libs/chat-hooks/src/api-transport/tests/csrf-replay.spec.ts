import { describe, expect, it, vi } from 'vitest';
import {
  CsrfReplayStatus,
  readResponseBody,
  replayWithFreshCsrfToken,
  type CsrfReplayDeps,
} from '../csrf-replay';

const URL = '/api/v1/things';

const makeDeps = (overrides: Partial<CsrfReplayDeps> = {}): CsrfReplayDeps => ({
  getCsrfToken: vi.fn(() => 'stale'),
  refreshCsrfToken: vi.fn(),
  notifyUnauthorized: vi.fn(),
  createUnauthorizedError: (url) =>
    Object.assign(new Error(`Unauthorized: ${url}`), {
      status: 401 as const,
      url,
    }),
  ...overrides,
});

describe('replayWithFreshCsrfToken', () => {
  it('refreshes the token and sends the request again with it', async () => {
    const deps = makeDeps();
    vi.mocked(deps.refreshCsrfToken).mockResolvedValue({
      status: 'ok',
      token: 'fresh',
    });
    const response = new Response(null, { status: 200 });
    const send = vi.fn().mockResolvedValue(response);

    const result = await replayWithFreshCsrfToken(deps, {
      url: URL,
      sentToken: 'stale',
      send,
    });

    expect(result).toEqual({ status: CsrfReplayStatus.Replayed, response });
    expect(deps.refreshCsrfToken).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith('fresh');
  });

  it('reuses a token a concurrent request already refreshed', async () => {
    const deps = makeDeps({ getCsrfToken: vi.fn(() => 'rotated-elsewhere') });
    const send = vi.fn().mockResolvedValue(new Response(null));

    await replayWithFreshCsrfToken(deps, {
      url: URL,
      sentToken: 'stale',
      send,
    });

    expect(deps.refreshCsrfToken).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith('rotated-elsewhere');
  });

  it('refreshes when the request carried no token and none is held', async () => {
    const deps = makeDeps({ getCsrfToken: vi.fn(() => null) });
    vi.mocked(deps.refreshCsrfToken).mockResolvedValue({
      status: 'ok',
      token: 'fresh',
    });
    const send = vi.fn().mockResolvedValue(new Response(null));

    await replayWithFreshCsrfToken(deps, { url: URL, sentToken: null, send });

    expect(deps.refreshCsrfToken).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith('fresh');
  });

  it('signals the host and throws its error when the session is gone', async () => {
    const deps = makeDeps();
    vi.mocked(deps.refreshCsrfToken).mockResolvedValue({
      status: 'unauthorized',
    });
    const send = vi.fn();

    await expect(
      replayWithFreshCsrfToken(deps, { url: URL, sentToken: 'stale', send }),
    ).rejects.toMatchObject({ status: 401, url: URL });

    expect(deps.notifyUnauthorized).toHaveBeenCalledWith(URL);
    expect(send).not.toHaveBeenCalled();
  });

  it('reports a failed refresh without sending anything', async () => {
    const deps = makeDeps();
    vi.mocked(deps.refreshCsrfToken).mockResolvedValue({ status: 'failed' });
    const send = vi.fn();

    const result = await replayWithFreshCsrfToken(deps, {
      url: URL,
      sentToken: 'stale',
      send,
    });

    expect(result).toEqual({ status: CsrfReplayStatus.RefreshFailed });
    expect(send).not.toHaveBeenCalled();
    expect(deps.notifyUnauthorized).not.toHaveBeenCalled();
  });
});

describe('readResponseBody', () => {
  it('reads the body without consuming the response', async () => {
    const response = new Response('payload', { status: 403 });

    expect(await readResponseBody(response)).toBe('payload');
    expect(await response.text()).toBe('payload');
  });

  it('returns an empty string when the body cannot be read', async () => {
    const response = new Response('payload');
    await response.text();

    expect(await readResponseBody(response)).toBe('');
  });
});
