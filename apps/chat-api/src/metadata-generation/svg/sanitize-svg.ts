import sanitizeHtml from 'sanitize-html';

export const SVG_MAX_BYTES = 1024 * 1024;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const ALLOWED_TAGS = [
  'svg',
  'g',
  'defs',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'mask',
];

const DRAWABLE_TAGS = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
]);

/** Containers whose children are never painted on their own. */
const NON_RENDERING_TAGS = new Set([
  'defs',
  'clipPath',
  'mask',
  'linearGradient',
  'radialGradient',
]);

const ALLOWED_ATTRIBUTES = [
  'id',
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'width',
  'height',
  'points',
  'offset',
  'transform',
  'opacity',
  'fill',
  'fill-opacity',
  'fill-rule',
  'clip-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stop-color',
  'stop-opacity',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'clip-path',
  'clipPathUnits',
  'mask',
  'maskUnits',
  'maskContentUnits',
  'style',
  'href',
  'xlink:href',
];

const ROOT_ATTRIBUTES = [
  'xmlns',
  'xmlns:xlink',
  'viewBox',
  'width',
  'height',
  'preserveAspectRatio',
];

/** Elements whose text is dropped together with the element itself. */
const TEXT_DROPPED_TAGS = [
  'script',
  'style',
  'text',
  'tspan',
  'textPath',
  'title',
  'desc',
  'metadata',
  'foreignObject',
  'iframe',
  'textarea',
  'option',
];

const URL_CALL = /url\s*\(/gi;
const URL_REFERENCE = /url\s*\(\s*(['"]?)([^'")]*)\1\s*\)/gi;
const SAME_DOCUMENT_ID = /^#[A-Za-z0-9_.:-]+$/;

/**
 * Whether every `url(` in the value is a well-formed reference to an id in the
 * same document. A value without `url(` passes.
 * @param value - decoded attribute value
 */
const hasOnlyLocalUrls = (value: string): boolean => {
  const calls = value.match(URL_CALL)?.length ?? 0;
  if (calls === 0) return true;
  let references = 0;
  for (const match of value.matchAll(URL_REFERENCE)) {
    if (!SAME_DOCUMENT_ID.test(match[2].trim())) return false;
    references++;
  }
  return references === calls;
};

/**
 * Decides whether an attribute value may stay: links only to `#fragment`,
 * `url()` only to same-document ids, and no stylesheet imports, script
 * schemes, CSS escapes or `expression()`.
 * @param name - attribute name
 * @param value - decoded attribute value
 */
const isSafeAttribute = (name: string, value: string): boolean => {
  // A CSS escape (`\75 rl(`) decodes back into `url(` in any presentation attribute.
  if (value.includes('\\')) return false;
  if (name === 'href' || name === 'xlink:href') return value.startsWith('#');
  if (!hasOnlyLocalUrls(value)) return false;
  if (name === 'style')
    return !/@import|expression\s*\(|javascript:|<|&#/i.test(value);
  return true;
};

const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

/**
 * Whether a namespace declaration is one of the two this sanitizer keeps: the
 * SVG default namespace and the `xlink` prefix, each with its exact URI.
 * @param name - attribute name starting with `xmlns`
 * @param value - declared namespace URI
 */
const isAllowedNamespace = (name: string, value: string): boolean =>
  (name === 'xmlns' && value === SVG_NAMESPACE) ||
  (name === 'xmlns:xlink' && value === XLINK_NAMESPACE);

const TAG_TOKEN =
  /<(\/?)([A-Za-z][\w:.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;

/**
 * Checks the sanitized markup is exactly one `<svg>` root with nothing around
 * it, no text, the SVG namespace on the root and something that paints. The
 * serialized form escapes `<` and `>` in text and attribute values, so tag
 * tokens can be read without a second parser.
 * @param markup - output of the allowlist pass
 */
const isVerifiedSvg = (markup: string): boolean => {
  const document = markup.trim();
  if (!document.startsWith('<svg') || !document.endsWith('</svg>'))
    return false;
  const rootTag = /^<svg\b([^>]*)>/.exec(document);
  if (
    !rootTag ||
    !/\sxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(rootTag[0])
  )
    return false;

  const stack: string[] = [];
  let cursor = 0;
  let hasDrawable = false;
  let closedRootAt = -1;
  for (const token of document.matchAll(TAG_TOKEN)) {
    const [raw, closing, name, , selfClosing] = token;
    const index = token.index;
    if (document.slice(cursor, index).trim() !== '') return false;
    cursor = index + raw.length;
    if (closedRootAt !== -1) return false;
    if (closing) {
      if (stack.pop() !== name) return false;
      if (stack.length === 0) closedRootAt = cursor;
      continue;
    }
    if (stack.length === 0 && (name !== 'svg' || index !== 0)) return false;
    if (name === 'svg' && stack.length > 0) return false;
    if (
      DRAWABLE_TAGS.has(name) &&
      !stack.some((open) => NON_RENDERING_TAGS.has(open))
    )
      hasDrawable = true;
    if (!selfClosing) stack.push(name);
  }
  return (
    closedRootAt === document.length &&
    cursor === document.length &&
    stack.length === 0 &&
    hasDrawable
  );
};

/**
 * Sanitizes model-written SVG for storage. An allowlist pass keeps only static
 * shapes, gradients, clip paths and masks with presentation attributes, then a
 * verification step rejects anything that is not exactly one namespaced
 * `<svg>` root that paints something. Output that fails verification is never
 * repaired.
 * @param svg - SVG document text from the model
 * @returns the sanitized document, or `undefined` when it is unusable
 */
export const sanitizeSvg = (svg: string): string | undefined => {
  if (Buffer.byteLength(svg) > SVG_MAX_BYTES) return undefined;
  const sanitized = sanitizeHtml(svg, {
    parser: { xmlMode: true },
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      '*': ALLOWED_ATTRIBUTES,
      svg: [...ALLOWED_ATTRIBUTES, ...ROOT_ATTRIBUTES],
    },
    disallowedTagsMode: 'discard',
    nonTextTags: TEXT_DROPPED_TAGS,
    transformTags: {
      '*': (tagName, attribs) => {
        const kept: Record<string, string> = {};
        for (const [name, value] of Object.entries(attribs)) {
          if (name === 'xmlns' || name.startsWith('xmlns:')) {
            if (tagName === 'svg' && isAllowedNamespace(name, value))
              kept[name] = value;
          } else if (isSafeAttribute(name, value)) {
            kept[name] = value;
          }
        }
        return { tagName, attribs: kept };
      },
    },
  });
  if (Buffer.byteLength(sanitized) > SVG_MAX_BYTES) return undefined;
  return isVerifiedSvg(sanitized) ? sanitized.trim() : undefined;
};

/**
 * Cuts the SVG document out of a model reply that may wrap it in a code fence
 * or a sentence. Returns `undefined` when the reply holds no `<svg` … `</svg>`
 * pair; the cut text still goes through {@link sanitizeSvg}.
 * @param reply - message content of the model reply
 */
export const extractSvgDocument = (reply: unknown): string | undefined => {
  if (typeof reply !== 'string') return undefined;
  const start = reply.indexOf('<svg');
  const end = reply.lastIndexOf('</svg>');
  if (start === -1 || end < start) return undefined;
  return reply.slice(start, end + '</svg>'.length);
};
