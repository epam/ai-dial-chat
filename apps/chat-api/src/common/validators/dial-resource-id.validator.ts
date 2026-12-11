import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import {
  decodeSegment,
  hasForbiddenNameChar,
  isDotSegment,
} from './dial-core-rules';

/*
 * An id is in URL form: a raw `?` or `#` would start a query or fragment, and
 * a malformed `%` escape is not valid percent-encoding. The shared character
 * rules mirror DIAL Core's own path rules (see `dial-core-rules.ts`).
 */
const MALFORMED_PERCENT_ENCODING = /%(?![0-9A-Fa-f]{2})/;

const isEmptyOrDotSegment = (segment: string): boolean =>
  segment === '' || isDotSegment(segment);

const hasValidSegments = (value: string): boolean =>
  value.split('/').every((rawSegment) => {
    if (rawSegment === '') return false;

    const decoded = decodeSegment(rawSegment);
    if (hasForbiddenNameChar(decoded)) return false;

    return !decoded.split('/').some(isEmptyOrDotSegment);
  });

/**
 * Returns `true` when `value` is a well-formed DIAL Core resource id
 * (`{type}/{bucket}/{path}`) in URL form: no leading `/`, no empty, `.` or
 * `..` segment (literal or percent-encoded), no `\`, `{`, `}`, `"`, `?`, `#`
 * or control character, and no malformed percent-encoding. Each segment is
 * decoded once and re-split on `/` so `..%2Fx` and `%2e%2e` cannot hide a
 * traversal segment, while a legitimate `%2F` inside a name stays valid.
 *
 * Use this for an id that is embedded in a URL as it stands, exactly as Core
 * emits it: conversation and prompt ids and the `itemId` of the share
 * endpoints. A value that is decoded by the framework or re-encoded before it
 * reaches Core is checked by {@link isPlainDialResourceId}.
 * @param value - candidate id
 */
export const isDialResourceId = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value.startsWith('/') || value.includes('?') || value.includes('#')) {
    return false;
  }
  if (MALFORMED_PERCENT_ENCODING.test(value) || hasForbiddenNameChar(value)) {
    return false;
  }

  return hasValidSegments(value);
};

/**
 * Returns `true` when `value` is a DIAL Core resource id or name as plain
 * text: the same rules as {@link isDialResourceId}, except that `?`, `#` and a
 * literal `%` are ordinary name characters (an agent called `C# Expert`). Use
 * it for a route or query parameter, which the framework has already decoded,
 * and for a body field the service re-encodes per segment before it reaches
 * DIAL Core (`encodeDialResourcePath`). A segment may still be percent-encoded,
 * so an encoded id passes and an encoded `..` or `{` is refused.
 * @param value - candidate id or name
 */
export const isPlainDialResourceId = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value.startsWith('/') || hasForbiddenNameChar(value)) return false;

  return hasValidSegments(value);
};

export const DIAL_RESOURCE_ID_VALIDATION_MESSAGE =
  'must be a DIAL resource id without empty, dot, or dot-dot path segments ' +
  '(including when encoded), without backslashes, braces, quotes, query or ' +
  'fragment markers or control characters, and with valid percent-encoding';

/**
 * class-validator decorator for {@link isDialResourceId}.
 * @param validationOptions - standard class-validator options
 */
export const IsDialResourceId = (validationOptions?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isDialResourceId',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isDialResourceId,
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property ?? propertyName} ${DIAL_RESOURCE_ID_VALIDATION_MESSAGE}`;
        },
      },
    });
  };
};

export const PLAIN_DIAL_RESOURCE_ID_VALIDATION_MESSAGE =
  'must be a DIAL resource id or name without empty, dot, or dot-dot path ' +
  'segments (including when encoded), without backslashes, braces, quotes or ' +
  'control characters';

/**
 * class-validator decorator for {@link isPlainDialResourceId}.
 * @param validationOptions - standard class-validator options
 */
export const IsPlainDialResourceId = (
  validationOptions?: ValidationOptions,
) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isPlainDialResourceId',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isPlainDialResourceId,
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property ?? propertyName} ${PLAIN_DIAL_RESOURCE_ID_VALIDATION_MESSAGE}`;
        },
      },
    });
  };
};
