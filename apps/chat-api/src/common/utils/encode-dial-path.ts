import { safeDecodeURIComponent } from './uri';

// TODO: Remove this once the DIAL SDK encodes resource path segments internally.
export const encodeDialResourcePath = (path: string): string =>
  path
    .split('/')
    .map((segment) => encodeURIComponent(safeDecodeURIComponent(segment)))
    .join('/');

/**
 * Percent-encodes a resource path whose segments are already plain text,
 * segment by segment.
 *
 * Unlike {@link encodeDialResourcePath} it does not decode first. The
 * pre-decode there exists so an already-encoded resource url can be passed
 * through idempotently, but it is lossy for a *plain* name that legitimately
 * contains a percent escape: a folder literally called `test%20folder` would
 * decode to `test folder` and reach DIAL Core as a different resource
 * ([#8974](https://github.com/epam/ai-dial-chat/issues/8974)). Use this variant wherever the input is known to be plain —
 * a name or folder path that came off a request body, or out of DIAL Core's
 * decoded `name`/`parentPath` metadata fields.
 */
export const encodePlainDialResourcePath = (path: string): string =>
  path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');

/** The characters Guava's `urlPathSegmentEscaper`, which DIAL Core writes its urls with, leaves raw and `encodeURIComponent` encodes. */
const CORE_RAW_ESCAPES = /%(?:24|26|2B|2C|3B|3D|3A|40)/gi;

/**
 * Percent-encodes a resource path the way DIAL Core writes its own urls
 * (`ResourceDescriptor.getUrl()`, Guava's `urlPathSegmentEscaper`). DIAL Core
 * compares the urls of a share request, as plain strings, with the ones it
 * builds itself, so a url that is only encoded differently, for example
 * `Q%26A.pdf` for `Q&A.pdf`, is not recognised as the same resource and is
 * granted twice.
 *
 * Like {@link encodeDialResourcePath} it decodes each segment first, so an
 * already-encoded url is not double-encoded; it then leaves `$ & + , ; = : @`
 * raw, the only characters `encodeURIComponent` encodes and Core does not.
 * @param path - a resource path or url, raw or percent-encoded, segment by segment
 */
export const encodeDialResourcePathLikeCore = (path: string): string =>
  path
    .split('/')
    .map((segment) =>
      encodeURIComponent(safeDecodeURIComponent(segment)).replace(
        CORE_RAW_ESCAPES,
        (escape) => String.fromCharCode(parseInt(escape.slice(1), 16)),
      ),
    )
    .join('/');
