import { ResponseError } from '@epam/ai-dial-chat-api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getThemeAssetUrl, getThemeCatalog } from '../themes.api';

const mockFetch = (body: unknown, status = 200) => {
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('getThemeCatalog', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches the canonical catalog with the caller signal and resolves to it unchanged', async () => {
    const catalog = {
      themes: [{ id: 'dark', displayName: 'Dark', colors: {} }],
      images: { chatLogoDark: 'chat-logo-dark.svg' },
    };
    const fetchMock = mockFetch(catalog);
    const controller = new AbortController();

    expect(await getThemeCatalog(controller.signal)).toEqual(catalog);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/themes',
      expect.objectContaining({ method: 'GET', signal: controller.signal }),
    );
  });

  it('rejects when the endpoint responds 503', async () => {
    mockFetch({ statusCode: 503 }, 503);

    await expect(getThemeCatalog()).rejects.toBeInstanceOf(ResponseError);
  });
});

describe('getThemeAssetUrl', () => {
  it('builds the versioned asset URL', () => {
    expect(getThemeAssetUrl('acme-logo-3f9a1c2b7d4e5f60')).toBe(
      '/api/v1/themes/assets/acme-logo-3f9a1c2b7d4e5f60',
    );
  });

  it('encodes the asset ID as one path segment', () => {
    expect(getThemeAssetUrl('a/../b')).toBe('/api/v1/themes/assets/a%2F..%2Fb');
  });
});
