/** Options for {@link fetchPdfPreviewBlob}. */
export interface FetchPdfPreviewOptions {
  /** Send browser cookies to an allowed cross-origin host; redirects are then refused. */
  withExternalCredentials: boolean;
}

/**
 * Fetches a PDF document for preview. The caller decides whether the URL is
 * an allowed cross-origin host; this function only applies the matching
 * request options. Throws `HTTP <status>` on a non-OK response.
 */
export const fetchPdfPreviewBlob = async (
  url: string,
  { withExternalCredentials }: FetchPdfPreviewOptions,
): Promise<Blob> => {
  /*
   * Fetch cannot validate each redirect destination before sending cookies.
   * Credentialed cross-origin requests must return the document directly.
   */
  const response = await fetch(
    url,
    withExternalCredentials
      ? { credentials: 'include', redirect: 'error' }
      : { credentials: 'same-origin' },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
};
