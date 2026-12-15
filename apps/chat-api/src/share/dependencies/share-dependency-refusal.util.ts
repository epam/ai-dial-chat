import { extractDialErrorMessage } from '../../common/dial/dial-error.mapper';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { normalizeResourceUrl } from '../../publish/dependencies/publish-dependency.util';

/** DIAL Core's `400` text for an application whose schema names a file outside the requester's bucket; the url is the application's. */
const REFUSED_APPLICATION_PATTERN =
  /All files in the application (\S+) should belong to a requester/;

/**
 * Finds the dependency application a DIAL Core `400` refusal is about.
 * Anything else, including the same text for the shared application itself, gives `undefined` so the existing mapping applies.
 * @param errorBody - the error body of the refused share request
 * @param dependencyApplicationUrls - resource urls of the dependency applications of the request
 * @returns the matching entry of `dependencyApplicationUrls`, compared percent-decoded
 */
export const findRefusedDependencyApplication = (
  errorBody: unknown,
  dependencyApplicationUrls: string[],
): string | undefined => {
  const message = extractDialErrorMessage(errorBody);
  const refusedUrl =
    message == null
      ? undefined
      : REFUSED_APPLICATION_PATTERN.exec(message)?.[1];
  if (refusedUrl == null) return undefined;

  const decodedRefusedUrl = safeDecodeURIComponent(refusedUrl);
  return dependencyApplicationUrls.find(
    (url) =>
      safeDecodeURIComponent(normalizeResourceUrl(url)) === decodedRefusedUrl,
  );
};
