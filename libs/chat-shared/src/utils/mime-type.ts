import { MIME_TYPE_ALIASES } from '../constants/mime-types';
import { AttachmentType } from '../types/attachment';
import { MimeProfile, MIMEType } from '../types/mime-type';

/**
 * Maps a lowercased file extension (without a leading dot) to a `MIMEType`.
 * Extensions with no well-known MIME type fall back to `MIMEType.Plain` when
 * they are still text-previewable source/config formats, so a caller can
 * distinguish "recognized as text" from "genuinely unrecognized"
 * (`undefined`).
 */
const EXTENSION_TO_MIME_TYPE: Record<string, MIMEType> = {
  // Markup / text
  md: MIMEType.Markdown,
  markdown: MIMEType.Markdown,
  txt: MIMEType.Plain,
  html: MIMEType.HTML,
  htm: MIMEType.HTML,
  xhtml: MIMEType.XHTML,
  css: MIMEType.CSS,
  scss: MIMEType.Plain,
  sass: MIMEType.Plain,
  less: MIMEType.Plain,
  js: MIMEType.JavaScript,
  mjs: MIMEType.JavaScript,
  cjs: MIMEType.JavaScript,
  jsx: MIMEType.JavaScript,
  ts: MIMEType.TypeScript,
  mts: MIMEType.TypeScript,
  cts: MIMEType.TypeScript,
  tsx: MIMEType.TypeScript,
  csv: MIMEType.CSV,
  tsv: MIMEType.Plain,

  // Data formats
  json: MIMEType.JSON,
  jsonl: MIMEType.JSON,
  ndjson: MIMEType.JSON,
  xml: MIMEType.XML,
  pdf: MIMEType.PDF,
  zip: MIMEType.ZIP,
  gz: MIMEType.GZIP,
  gzip: MIMEType.GZIP,

  // Source code and config, previewable as plain text
  yaml: MIMEType.Plain,
  yml: MIMEType.Plain,
  toml: MIMEType.Plain,
  ini: MIMEType.Plain,
  conf: MIMEType.Plain,
  cfg: MIMEType.Plain,
  py: MIMEType.Plain,
  rb: MIMEType.Plain,
  go: MIMEType.Plain,
  rs: MIMEType.Plain,
  java: MIMEType.Plain,
  kt: MIMEType.Plain,
  swift: MIMEType.Plain,
  c: MIMEType.Plain,
  h: MIMEType.Plain,
  cpp: MIMEType.Plain,
  cs: MIMEType.Plain,
  sh: MIMEType.Plain,
  bash: MIMEType.Plain,
  zsh: MIMEType.Plain,
  fish: MIMEType.Plain,
  ps1: MIMEType.Plain,
  log: MIMEType.Plain,
  env: MIMEType.Plain,
  sql: MIMEType.Plain,

  // Images
  jpg: MIMEType.JPEG,
  jpeg: MIMEType.JPEG,
  png: MIMEType.PNG,
  gif: MIMEType.GIF,
  webp: MIMEType.WebP,
  bmp: MIMEType.BMP,
  svg: MIMEType.SVG,

  // Audio
  mp3: MIMEType.MP3,
  wav: MIMEType.WAV,
  ogg: MIMEType.OGG,
};

/** Lowercases a MIME type and strips its parameters, e.g. `'Application/JSON; charset=utf-8'` -> `'application/json'`. */
export const getBaseMimeType = (mimeType: string): string =>
  mimeType.toLowerCase().split(';')[0].trim();

/** A MIME type split into its lower-cased base type and parameters. */
export interface ParsedMimeType {
  /** Lower-cased `type/subtype` without parameters; `''` for a blank input. */
  baseType: string;
  /** Parameters keyed by lower-cased name, values lower-cased with surrounding quotes and whitespace removed. */
  params: Record<string, string>;
}

/**
 * Splits a MIME type string on `;` while keeping a `;` that sits inside a
 * double-quoted parameter value.
 * @param value - MIME type with optional parameters
 */
const splitMimeSegments = (value: string): string[] => {
  const segments: string[] = [];
  let current = '';
  let inQuotes = false;
  for (const char of value) {
    if (char === '"') inQuotes = !inQuotes;
    if (char === ';' && !inQuotes) {
      segments.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  segments.push(current);
  return segments;
};

/**
 * Parses a MIME type such as `Text/HTML; charset=utf-8; Profile="dial-inline"`
 * into a lower-cased base type and parameters. Tolerates extra whitespace and
 * quoted values; parameters without a name or without `=` are dropped.
 * @param value - MIME type with optional parameters
 */
export const parseMimeType = (value: string): ParsedMimeType => {
  const [base, ...rest] = splitMimeSegments(value);
  const params: Record<string, string> = {};
  for (const segment of rest) {
    const eq = segment.indexOf('=');
    if (eq === -1) continue;
    const name = segment.slice(0, eq).trim().toLowerCase();
    if (name === '') continue;
    params[name] = segment
      .slice(eq + 1)
      .trim()
      .replace(/^"(.*)"$/, '$1')
      .trim()
      .toLowerCase();
  }
  return { baseType: base.trim().toLowerCase(), params };
};

/**
 * Whether a MIME type marks an inline HTML widget: base type `text/html` with
 * `profile=dial-inline`. Case, whitespace, quoting and other parameters do not
 * matter.
 * @param mimeType - attachment content type, if any
 */
export const isInlineHtmlWidgetMime = (
  mimeType: string | undefined,
): boolean => {
  if (mimeType == null) return false;
  const { baseType, params } = parseMimeType(mimeType);
  return (
    baseType === MIMEType.HTML && params.profile === MimeProfile.DialInline
  );
};

/**
 * Returns the canonical spelling of a MIME type: parameters stripped, lowercased,
 * and known aliases resolved through `MIME_TYPE_ALIASES` (`'text/json'` ->
 * `'application/json'`). Wildcards and unrecognized types are returned unchanged
 * apart from that normalization.
 */
export const normalizeMimeType = (mimeType: string): string => {
  const baseMimeType = getBaseMimeType(mimeType);
  return MIME_TYPE_ALIASES[baseMimeType] ?? baseMimeType;
};

/** Strips a trailing `?query` string and/or `#fragment` from a URL or path. */
export const stripUrlQueryAndFragment = (url: string): string =>
  url.split(/[?#]/)[0];

/**
 * Infers a `MIMEType` from a file path's extension, ignoring any query string
 * or `#` fragment. Returns `undefined` when the path has no extension or the
 * extension is not recognized.
 */
export const inferMimeTypeFromPath = (path: string): MIMEType | undefined => {
  const clean = stripUrlQueryAndFragment(path);
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx === -1) return undefined;
  const ext = clean.slice(dotIdx + 1).toLowerCase();
  return Object.prototype.hasOwnProperty.call(EXTENSION_TO_MIME_TYPE, ext)
    ? EXTENSION_TO_MIME_TYPE[ext]
    : undefined;
};

/** Classifies a MIME type into an `AttachmentType` by prefix (`image/*` / `audio/*`), defaulting to `File`. */
export const getAttachmentTypeFromMime = (
  mimeType: string | undefined,
): AttachmentType => {
  const baseType = mimeType != null ? parseMimeType(mimeType).baseType : '';
  if (baseType.startsWith('image/')) return AttachmentType.Image;
  if (baseType.startsWith('audio/')) return AttachmentType.Audio;
  return AttachmentType.File;
};
