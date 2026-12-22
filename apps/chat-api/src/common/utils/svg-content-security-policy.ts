import {
  removeResponseHeader,
  setResponseHeader,
  type HttpResponse,
} from '../../http';

/*
 * An SVG is an active document: opened directly from this origin it could run
 * embedded scripts. This policy is scoped to the image response itself, so it
 * holds even when the global CSP runs in report-only mode, and it does not
 * affect rendering through <img>, CSS background-image, or <link rel="icon">.
 * Shared by every endpoint that serves an SVG from an external source.
 */
export const SVG_CONTENT_SECURITY_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; sandbox";

/**
 * Returns whether a download's `content-type` is an XML document a browser
 * renders as a page and lets run script: SVG, XHTML, MathML and any other
 * `+xml` type, plus plain `text/xml` and `application/xml`, which run the same
 * script when the markup carries the SVG or XHTML namespace.
 * @param contentType - the `content-type` header value, if any
 */
export const isActiveXmlContentType = (
  contentType: string | undefined,
): boolean => {
  const mediaType = contentType?.split(';')[0].trim().toLowerCase();
  if (!mediaType) return false;
  return (
    mediaType === 'text/xml' ||
    mediaType === 'application/xml' ||
    mediaType.endsWith('+xml')
  );
};

/**
 * Sandboxes an XML download whose headers are already set on `res`, so a
 * script inside it never runs on the chat origin however the file is opened.
 * @param res - the response about to stream the document
 */
export const applyXmlSandboxHeaders = (res: HttpResponse): void => {
  setResponseHeader(
    res,
    'Content-Security-Policy',
    SVG_CONTENT_SECURITY_POLICY,
  );
  /* Never leave a stale report-only policy beside the enforced one above. */
  removeResponseHeader(res, 'Content-Security-Policy-Report-Only');
};
