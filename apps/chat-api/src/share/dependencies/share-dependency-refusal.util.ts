import { extractDialErrorMessage } from '../../common/dial/dial-error.mapper';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { normalizeResourceUrl } from '../../publish/dependencies/publish-dependency.util';

/** DIAL Core's `400` text for an application whose schema names a file outside the requester's bucket; the url is the application's. */
const REFUSED_APPLICATION_PATTERN =
  /All files in the application (\S+) should belong to a requester/;

/**
 * Finds the application a DIAL Core `400` refusal is about among the applications of a share request: a dependency application or the shared one.
 * Any other text, or an application that is not among `applicationUrls`, gives `undefined` so the existing mapping applies.
 * @param errorBody - the error body of the refused share request
 * @param applicationUrls - resource urls of the applications to look for
 * @returns the matching entry of `applicationUrls`, compared percent-decoded
 */
export const findRefusedApplication = (
  errorBody: unknown,
  applicationUrls: string[],
): string | undefined => {
  const message = extractDialErrorMessage(errorBody);
  const refusedUrl =
    message == null
      ? undefined
      : REFUSED_APPLICATION_PATTERN.exec(message)?.[1];
  if (refusedUrl == null) return undefined;

  const decodedRefusedUrl = safeDecodeURIComponent(refusedUrl);
  return applicationUrls.find(
    (url) =>
      safeDecodeURIComponent(normalizeResourceUrl(url)) === decodedRefusedUrl,
  );
};
