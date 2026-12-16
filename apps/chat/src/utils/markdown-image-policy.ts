import type { MarkdownImageUrlContext } from '@epam/ai-dial-chat-shared';
import { ApiEndpoints } from '../server-api/base';
import { matchesAllowedOrigin } from './overlay-origin';

const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/*
 * Same-origin paths that serve an image from DIAL Core or the built frontend.
 * Every other same-origin path is refused: BFF routes such as
 * `/api/v1/deployment-route/…` and `/api/v1/toolsets/{name}/mcp-app-resource`
 * forward the path and query to a third party. A `[^/]+` segment is one
 * percent-encoded value, as `resolveProjectFileDownloadUrl` and
 * `getThemeAssetUrl` write it.
 */
const FIRST_PARTY_IMAGE_PATHS: RegExp[] = [
  new RegExp(`^${escapeRegExp(ApiEndpoints.FILES_DOWNLOAD)}$`),
  new RegExp(
    `^${escapeRegExp(ApiEndpoints.PROJECTS)}/[^/]+/(?:files|artifacts)/[^/]+$`,
  ),
  new RegExp(`^${escapeRegExp(ApiEndpoints.THEME_ASSETS)}/[^/]+$`),
  new RegExp(`^${escapeRegExp(ApiEndpoints.THEME_ICON)}$`),
  // The Vite build output.
  /^\/assets\/.+$/,
  // A file at the site root, such as `/favicon.ico`.
  /^\/[^/]+\.[A-Za-z0-9]+$/,
];

/**
 * Whether a same-origin pathname, already normalised by `URL`, is one of the
 * app's own image endpoints. Matching is case-sensitive, so `/API/…` is refused.
 */
export const isFirstPartyImagePath = (pathname: string): boolean =>
  FIRST_PARTY_IMAGE_PATHS.some((pattern) => pattern.test(pathname));

/**
 * Whether a Markdown image may be fetched: a same-origin URL only from the
 * app's own image endpoints, a cross-origin URL only from an origin matched by
 * `allowedOrigins` (normalised `MARKDOWN_IMAGE_ALLOWED_ORIGINS`).
 */
export const isMarkdownImageAllowed = (
  url: URL,
  { isSameOrigin }: MarkdownImageUrlContext,
  allowedOrigins: string[],
): boolean =>
  isSameOrigin
    ? isFirstPartyImagePath(url.pathname)
    : matchesAllowedOrigin(url.origin, allowedOrigins);
