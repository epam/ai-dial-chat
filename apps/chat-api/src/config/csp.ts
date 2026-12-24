import type { HelmetOptions } from 'helmet';

export enum CspMode {
  ReportOnly = 'report-only',
  Enforce = 'enforce',
}

export const CSP_NONCE_PLACEHOLDER = '__DIAL_CSP_NONCE__';

interface CspOptions {
  allowedConnectOrigins?: string[];
  /** Deduplicated union of `CONTENT_IMAGE_ALLOWED_ORIGINS` and `UI_IMAGE_ALLOWED_ORIGINS` appended to `img-src`. */
  allowedImageOrigins?: string[];
  nonce?: string;
  /** Hash sources (`sha256-<base64>`) of the inline scripts the served HTML carries. */
  scriptHashes?: string[];
  allowWasm?: boolean;
  allowInlineStyles?: boolean;
  allowStyleAttributes?: boolean;
  reportOnly?: boolean;
  reportUri?: string;
}

/**
 * Returns the deduplicated union of the content and UI image origin lists, in
 * first-seen order, for the shell `img-src`. The preview policy never uses
 * this union: HTML previews take the content list alone.
 */
export const mergeImageOrigins = (
  contentOrigins: string[] = [],
  uiOrigins: string[] = [],
): string[] => [...new Set([...contentOrigins, ...uiOrigins])];

export interface HtmlPreviewCspOptions {
  /** `CONTENT_IMAGE_ALLOWED_ORIGINS`: the only external image hosts a preview may use. */
  contentImageOrigins?: string[];
  /** Validated `CSP_REPORT_URI`; adds the reporting directives when set. */
  reportUri?: string;
}

export const buildFrameSrcDirective = (
  allowedIframeOrigins: string[],
): string[] => ["'self'", ...allowedIframeOrigins];

/** Returns the origin of `url`, or `undefined` when it cannot be parsed. */
export const extractOrigin = (url: string): string | undefined => {
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
};

/**
 * Returns whether `url`'s origin is covered by `allowedIframeOrigins`, which
 * `frame-src` is built from — either by an exact origin entry or by a
 * leading-wildcard-label entry (`scheme://*.host[:port]`). `'self'` is not
 * considered, so a same-origin URL reads as not covered; callers that only
 * warn should say so. An unparseable `url` returns `false`.
 */
export const isOriginAllowedForIframe = (
  url: string,
  allowedIframeOrigins: string[],
): boolean => {
  const origin = extractOrigin(url);
  if (origin == null) {
    return false;
  }
  const target = new URL(origin);

  return allowedIframeOrigins.some((entry) => {
    const trimmed = entry.trim();
    if (trimmed === '') {
      return false;
    }
    /*
     * A wildcard entry only ever carries the single leading label form the
     * env validator enforces, so stripping `*.` yields a parseable origin
     * whose host is the suffix the pattern accepts.
     */
    const isWildcard = trimmed.includes('*.');
    const candidate = extractOrigin(trimmed.replace('*.', ''));
    if (candidate == null) {
      return false;
    }
    if (!isWildcard) {
      return candidate === origin;
    }
    const pattern = new URL(candidate);
    /*
     * A strict subdomain only: CSP's `*.example.com` does not cover the bare
     * apex, so treating it as covered would suppress the warning in a case the
     * browser blocks.
     */
    return (
      target.protocol === pattern.protocol &&
      target.port === pattern.port &&
      target.hostname.endsWith(`.${pattern.hostname}`)
    );
  });
};

/**
 * Builds the CSP `frame-ancestors` directive controlling which origins may
 * embed this app in an iframe. Defaults to a full deny (`'none'`) when no
 * origin is allowlisted; does not implicitly add `'self'`.
 */
export const buildFrameAncestorsDirective = (
  allowedOverlayOrigins: string[],
): string[] =>
  allowedOverlayOrigins.length > 0 ? allowedOverlayOrigins : ["'none'"];

/**
 * Builds the `frame-ancestors` directive for the HTML-preview download
 * response. `'self'` covers this app's own preview iframe; the overlay-host
 * origins cover the case where this app is itself embedded, since
 * `frame-ancestors` validates the full ancestor chain, not just the
 * immediate parent — so a bare `'self'` would fail that check for the host
 * page's origin whenever this app is embedded via `ALLOWED_IFRAME_ORIGINS`.
 */
export const buildDownloadFrameAncestorsDirective = (
  allowedIframeOrigins: string[],
): string[] => ["'self'", ...allowedIframeOrigins];

/**
 * Builds the `Permissions-Policy` header value delegating the
 * `local-network-access` feature to `'self'` plus every allowlisted iframe
 * origin. Helmet has no built-in support for this header, so `bootstrap.ts`
 * applies the returned value via its own middleware. Delegation lets the
 * `/apps-editor` embedded schema iframe — and any window it opens, such as
 * an identity-provider login popup — request the Local Network Access
 * permission needed when the embedded app's or its identity provider's
 * origin resolves to a private/internal IP address. Each origin is a quoted
 * Structured Fields string, as the header grammar requires; browsers discard
 * a bare origin as an invalid allowlist item.
 */
export const buildPermissionsPolicyHeader = (
  allowedIframeOrigins: string[],
): string =>
  `local-network-access=(self${allowedIframeOrigins.map((origin) => ` "${origin}"`).join('')})`;

/**
 * Builds the Helmet options used by `bootstrap.ts`'s security-headers middleware.
 * Disables `frameguard` (which sends `X-Frame-Options: SAMEORIGIN` by
 * default) only once at least one origin is allowlisted, relying solely on
 * CSP `frame-ancestors` for framing control in that case; the empty-allowlist
 * default-deny posture (frameguard enabled) is otherwise unchanged. Uses
 * `same-origin-allow-popups` for COOP so navigating an OAuth popup to an
 * external identity provider does not sever the opener's WindowProxy and
 * make an active popup look closed. The popup clears its own `window.opener`
 * before that navigation, preserving reverse-tabnabbing protection.
 *
 * `referrerPolicy` is overridden from Helmet's `no-referrer` default to
 * `strict-origin-when-cross-origin` (the modern browser default). This app's
 * pages embed sandboxed origins (e.g. the MCP app sandbox) in an iframe, and
 * that sandbox validates the iframe navigation's `Referer` header against its
 * own host-origin allowlist. `no-referrer` would strip the header entirely,
 * making every such embed fail with a 403 in the sandbox regardless of how
 * correctly its allowlist is configured.
 */
export const createHelmetOptions = (
  allowedIframeOrigins: string[],
  secureTransport = true,
  {
    allowedConnectOrigins = [],
    allowedImageOrigins = [],
    nonce,
    scriptHashes = [],
    allowWasm = false,
    allowInlineStyles = false,
    allowStyleAttributes = false,
    reportOnly = false,
    reportUri,
  }: CspOptions = {},
): HelmetOptions => ({
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: {
    reportOnly,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      styleSrc: [
        "'self'",
        ...(allowInlineStyles ? ["'unsafe-inline'"] : []),
        ...(!allowInlineStyles && nonce ? [`'nonce-${nonce}'`] : []),
      ],
      /*
       * Inline `style="..."` attributes cannot carry a nonce. Embedded editors such as
       * Monaco (the Quick Apps JSON editor) position every line with one, so they
       * render broken under `'none'`. `<style>` elements stay nonce-only, and the
       * flag is opt-in (`CSP_ALLOW_STYLE_ATTRIBUTES`).
       */
      styleSrcAttr: [
        allowInlineStyles || allowStyleAttributes
          ? "'unsafe-inline'"
          : "'none'",
      ],
      /*
       * Inter is self-hosted from `/assets`; `data:` covers fonts the
       * bundler inlines as base64 data URIs.
       */
      fontSrc: ["'self'", 'data:'],
      scriptSrc: [
        "'self'",
        /*
         * Only the exact inline scripts of the built `index.html` (the theme
         * paint in its head), never inline scripts in general.
         */
        ...scriptHashes.map((hash) => `'${hash}'`),
        /*
         * This permission belongs to the executing document/worker, never
         * to the API response returning document bytes or a WASM binary.
         */
        ...(allowWasm ? ["'wasm-unsafe-eval'"] : []),
      ],
      scriptSrcAttr: ["'none'"],
      workerSrc: ["'self'", 'blob:'],
      imgSrc: ["'self'", 'data:', 'blob:', ...allowedImageOrigins],
      mediaSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'", 'blob:', ...allowedConnectOrigins],
      frameSrc: buildFrameSrcDirective(allowedIframeOrigins),
      frameAncestors: buildFrameAncestorsDirective(allowedIframeOrigins),
      upgradeInsecureRequests: secureTransport ? [] : null,
      ...(reportUri ? { reportUri: [reportUri], reportTo: ['csp'] } : {}),
    },
  },
  frameguard: allowedIframeOrigins.length > 0 ? false : undefined,
  hsts: secureTransport
    ? {
        maxAge: 31536000, // 1 year in seconds
        includeSubDomains: true,
        preload: true,
      }
    : false,
});

/**
 * Builds the CSP for an HTML preview response (file and project downloads,
 * artifacts served as HTML and the inline-widget bootstrap) so it can render
 * live in the attachment-preview iframe (`src=`, not `srcdoc`) with its
 * inline scripts and styles intact. Self-contained reports need inline code,
 * so `script-src` and `style-src` allow `'unsafe-inline'`; the `sandbox`
 * directive is what neutralizes that: it forces the response to render at an
 * opaque origin with no `allow-same-origin`, even when opened directly (new
 * tab, bookmark, link). The iframe's own `sandbox="allow-scripts"` is
 * redundant defense-in-depth.
 *
 * `default-src` is `'none'`, so every fetch type is denied unless listed:
 * images may come from `data:`, `blob:` and `contentImageOrigins` only
 * (`CONTENT_IMAGE_ALLOWED_ORIGINS`; UI hosts never authorize them), fonts
 * from `data:`, media from `data:` and `blob:`. Network stylesheets, fonts,
 * media and scripts are blocked, and the app's own origin is not implicitly
 * permitted. `connect-src`, `object-src`, `base-uri`, `form-action`,
 * `worker-src`, `frame-src` and `child-src` each stay an explicit `'none'`
 * so removing one later cannot reopen it through `default-src`.
 * `frame-ancestors` combines `'self'` with `allowedIframeOrigins` because the
 * directive validates the whole ancestor chain, including an overlay host.
 * Use report-uri alone for the sandbox's opaque origin. Chromium suppresses
 * report-uri when report-to is present but does not deliver Reporting API
 * reports from this sandbox. The shell still supports both transports.
 */
export const createHtmlPreviewCspHeader = (
  allowedIframeOrigins: string[] = [],
  { contentImageOrigins = [], reportUri }: HtmlPreviewCspOptions = {},
): string => {
  const directives: [string, string][] = [
    ['default-src', "'none'"],
    ['script-src', "'unsafe-inline'"],
    ['style-src', "'unsafe-inline'"],
    ['style-src-attr', "'unsafe-inline'"],
    ['img-src', ['data:', 'blob:', ...contentImageOrigins].join(' ')],
    ['font-src', 'data:'],
    ['media-src', 'data: blob:'],
    ['connect-src', "'none'"],
    ['object-src', "'none'"],
    ['base-uri', "'none'"],
    ['form-action', "'none'"],
    ['worker-src', "'none'"],
    ['frame-src', "'none'"],
    ['child-src', "'none'"],
    [
      'frame-ancestors',
      buildDownloadFrameAncestorsDirective(allowedIframeOrigins).join(' '),
    ],
    ['sandbox', 'allow-scripts'],
    ...(reportUri ? [['report-uri', reportUri] as [string, string]] : []),
  ];
  return directives.map(([key, value]) => `${key} ${value}`).join('; ');
};
