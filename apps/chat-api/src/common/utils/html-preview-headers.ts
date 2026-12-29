import type { ConfigService } from '@nestjs/config';
import {
  createHtmlPreviewCspHeader,
  type HtmlPreviewCspOptions,
} from '../../config/csp';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  getResponseHeader,
  removeResponseHeader,
  setResponseHeader,
  type HttpResponse,
} from '../../http';

/**
 * Reads the preview policy inputs from the validated environment: the content
 * image origins (never the UI list) and the optional reporting collector.
 */
export const getHtmlPreviewCspOptions = (
  configService: ConfigService<EnvironmentVariables, true>,
): HtmlPreviewCspOptions => {
  const reportUri = configService.get('CSP_REPORT_URI', { infer: true });
  return {
    contentImageOrigins:
      configService.get('CONTENT_IMAGE_ALLOWED_ORIGINS', { infer: true }) ?? [],
    reportUri: reportUri ? new URL(reportUri).href : undefined,
  };
};

/**
 * The sandbox reports directly via report-uri. Remove any stale shell
 * report-only policy and Reporting API endpoint.
 */
export const applyHtmlPreviewCsp = (
  res: HttpResponse,
  allowedIframeOrigins: string[],
  options: HtmlPreviewCspOptions,
): void => {
  setResponseHeader(
    res,
    'Content-Security-Policy',
    createHtmlPreviewCspHeader(allowedIframeOrigins, options),
  );
  removeResponseHeader(res, 'Content-Security-Policy-Report-Only');
  removeResponseHeader(res, 'Reporting-Endpoints');
};

/** Returns whether a download's `content-type` is an HTML document. */
export const isHtmlContentType = (contentType: string | undefined): boolean =>
  contentType?.toLowerCase().startsWith('text/html') ?? false;

/**
 * Makes an HTML download, whose headers are already set on `res`, render in
 * the attachment-preview iframe (`src=`) instead of downloading: sets the
 * sandboxed preview CSP and turns an `attachment` disposition into `inline`.
 */
export const applyHtmlPreviewHeaders = (
  res: HttpResponse,
  allowedIframeOrigins: string[],
  options: HtmlPreviewCspOptions,
): void => {
  /*
   * The `sandbox` directive of this policy forces the response to render at
   * an opaque origin however it is loaded (preview iframe, new tab, direct
   * link), so rendering it inline never runs its scripts on the chat origin.
   */
  applyHtmlPreviewCsp(res, allowedIframeOrigins, options);

  /*
   * A sandboxed iframe without `allow-downloads` refuses an `attachment`
   * response and never fires `load`. An explicit "download to disk" goes
   * through a same-origin `<a download>`, which ignores this header.
   */
  const disposition = getResponseHeader(res, 'Content-Disposition');
  if (typeof disposition === 'string') {
    setResponseHeader(
      res,
      'Content-Disposition',
      disposition.replace(/^attachment/i, 'inline'),
    );
  }
};
