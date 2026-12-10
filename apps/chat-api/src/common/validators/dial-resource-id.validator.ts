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

/**
 * Returns `true` when `value` is a well-formed DIAL Core resource id
 * (`{type}/{bucket}/{path}`): no leading `/`, no empty, `.` or `..` segment
 * (literal or percent-encoded), no `\`, `{`, `}`, `"`, `?`, `#` or control
 * character, and no malformed percent-encoding. Each segment is decoded once
 * and re-split on `/` so `..%2Fx` and `%2e%2e` cannot hide a traversal
 * segment, while a legitimate `%2F` inside a name stays valid.
 *
 * Use this for full resource ids exactly as DIAL Core emits them (conversation
 * and prompt ids, `itemId` of the share endpoints). For deployment or toolset
 * names validated against a strict character allowlist, use
 * {@link isSafeResourceId} instead.
 * @param value - candidate `itemId`
 */
export const isDialResourceId = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value.startsWith('/') || value.includes('?') || value.includes('#')) {
    return false;
  }
  if (MALFORMED_PERCENT_ENCODING.test(value) || hasForbiddenNameChar(value)) {
    return false;
  }

  return value.split('/').every((rawSegment) => {
    if (rawSegment === '') return false;

    const decoded = decodeSegment(rawSegment);
    if (hasForbiddenNameChar(decoded)) return false;

    return !decoded.split('/').some(isEmptyOrDotSegment);
  });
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
