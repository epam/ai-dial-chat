import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPdfPreviewBlob } from '../pdf-preview.api';

const URL_UNDER_TEST = 'https://docs.example.com/report.pdf';

const stubFetch = (response: Response) => {
  const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchSpy);
  return fetchSpy;
};

describe('fetchPdfPreviewBlob', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends cookies and refuses redirects for an allowed cross-origin host', async () => {
    const fetchSpy = stubFetch(new Response('pdf-bytes'));

    const blob = await fetchPdfPreviewBlob(URL_UNDER_TEST, {
      allowedOrigins: ['https://docs.example.com'],
    });

    expect(fetchSpy).toHaveBeenCalledWith(URL_UNDER_TEST, {
      credentials: 'include',
      redirect: 'error',
    });
    expect(await blob.text()).toBe('pdf-bytes');
  });

  it('keeps cookies same-origin for a host outside the allowlist', async () => {
    const fetchSpy = stubFetch(new Response('pdf-bytes'));

    await fetchPdfPreviewBlob(URL_UNDER_TEST, {
      allowedOrigins: ['https://other.example.com'],
    });

    expect(fetchSpy).toHaveBeenCalledWith(URL_UNDER_TEST, {
      credentials: 'same-origin',
    });
  });

  it('throws the HTTP status of a non-OK response', async () => {
    stubFetch(new Response('', { status: 403 }));

    await expect(
      fetchPdfPreviewBlob(URL_UNDER_TEST, { allowedOrigins: [] }),
    ).rejects.toThrow('HTTP 403');
  });
});
