/** A JSON Pointer (RFC 6901) that does not lead to a value of the document it was applied to. */
export class JsonPointerError extends Error {
  constructor() {
    super('A JSON Pointer does not lead to a value of the document');
    this.name = 'JsonPointerError';
  }
}

const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/;

/**
 * Splits a pointer into its unescaped reference tokens (`~1` is `/`, `~0` is `~`).
 * @param pointer - an RFC 6901 pointer such as `/application_properties/skills/0/url`
 * @throws {JsonPointerError} When the pointer does not start with `/`
 */
export const parseJsonPointer = (pointer: string): string[] => {
  if (!pointer.startsWith('/')) throw new JsonPointerError();
  return pointer
    .slice(1)
    .split('/')
    .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'));
};

/**
 * Reads the value a pointer leads to. A key is read only when the object owns
 * it, so a token such as `__proto__` leads nowhere.
 * @param document - a parsed JSON value
 * @param pointer - an RFC 6901 pointer
 * @throws {JsonPointerError} When any token does not lead to a value
 */
export const getJsonPointer = (document: unknown, pointer: string): unknown => {
  let current = document;
  for (const token of parseJsonPointer(pointer)) {
    if (Array.isArray(current)) {
      if (!ARRAY_INDEX.test(token) || Number(token) >= current.length) {
        throw new JsonPointerError();
      }
      current = current[Number(token)];
    } else if (
      typeof current === 'object' &&
      current !== null &&
      Object.hasOwn(current, token)
    ) {
      current = (current as Record<string, unknown>)[token];
    } else {
      throw new JsonPointerError();
    }
  }
  return current;
};

/**
 * Returns a copy of `document` with the value at `pointer` replaced. Only the
 * objects and arrays along the path are copied; `document` is never mutated.
 * The path must already exist: a missing key or index is an error, not a
 * place to create a value.
 * @param document - a parsed JSON value
 * @param pointer - an RFC 6901 pointer to an existing value
 * @param value - the value to put in its place
 * @throws {JsonPointerError} When any token does not lead to a value
 */
export const setJsonPointer = (
  document: unknown,
  pointer: string,
  value: unknown,
): unknown => {
  getJsonPointer(document, pointer);
  const replaceAt = (current: unknown, tokens: string[]): unknown => {
    if (tokens.length === 0) return value;
    const [token, ...rest] = tokens;
    if (Array.isArray(current)) {
      const copy = [...current];
      copy[Number(token)] = replaceAt(current[Number(token)], rest);
      return copy;
    }
    const record = current as Record<string, unknown>;
    return { ...record, [token]: replaceAt(record[token], rest) };
  };
  return replaceAt(document, parseJsonPointer(pointer));
};
