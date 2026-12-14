export const DESCRIPTION_MAX_CODE_POINTS = 500;

const FENCE = /```[a-zA-Z0-9_-]*\s*([\s\S]*?)```/;
const CONTROL_OR_INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/**
 * Parses a candidate string as a JSON object holding a string `description`.
 * @param candidate - text that may be a JSON object
 */
const parseDescription = (candidate: string): string | undefined => {
  try {
    const parsed: unknown = JSON.parse(candidate);
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    const value = (parsed as { description?: unknown }).description;
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Turns control and invisible formatting characters into spaces, collapses
 * whitespace and caps the length at 500 Unicode code points.
 * @param value - raw description text
 */
export const sanitizeDescription = (value: string): string =>
  [...value.replace(CONTROL_OR_INVISIBLE, ' ').replace(/\s+/gu, ' ').trim()]
    .slice(0, DESCRIPTION_MAX_CODE_POINTS)
    .join('')
    .trim();

/**
 * Reads the Description from a model reply of the form
 * `{ "description": "..." }`, also when the object is wrapped in a code fence
 * or surrounded by prose. Returns `undefined` when no usable text remains
 * after sanitizing.
 * @param content - message content of the model reply
 */
export const readDescriptionReply = (content: unknown): string | undefined => {
  if (typeof content !== 'string') return undefined;
  const trimmed = content.trim();
  const fenced = FENCE.exec(trimmed)?.[1]?.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  const candidates = [
    trimmed,
    fenced,
    start !== -1 && end > start ? trimmed.slice(start, end + 1) : undefined,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const description = parseDescription(candidate);
    if (description !== undefined)
      return sanitizeDescription(description) || undefined;
  }
  return undefined;
};
