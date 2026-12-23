import { registerDecorator, ValidationOptions } from 'class-validator';
import { IFRAME_ORIGIN_PATTERN } from './env-patterns';

const MAX_PORT = 65535;

/**
 * Returns whether `entry` is a usable image origin: it matches the origin
 * grammar shared with the iframe and connection lists, and, once an optional
 * leading wildcard label is removed, the browser's own URL parser accepts it
 * with a port inside 0-65535. The syntax check runs before any normalization
 * so a path or other tail can never be dropped silently.
 */
export const isImageOriginEntry = (entry: unknown): boolean => {
  if (typeof entry !== 'string' || !IFRAME_ORIGIN_PATTERN.test(entry)) {
    return false;
  }
  try {
    const url = new URL(entry.replace('*.', ''));
    if (url.port !== '' && Number(url.port) > MAX_PORT) {
      return false;
    }
    return url.pathname === '/' && url.search === '' && url.hash === '';
  } catch {
    return false;
  }
};

/**
 * Validates an already transformed image origin list. Applied only to the
 * two image settings (`CONTENT_IMAGE_ALLOWED_ORIGINS` and
 * `UI_IMAGE_ALLOWED_ORIGINS`); connection and iframe settings keep the plain
 * pattern check.
 */
export const IsImageOriginList =
  (variableName: string, validationOptions?: ValidationOptions) =>
  (object: object, propertyName: string): void => {
    registerDecorator({
      name: 'isImageOriginList',
      target: object.constructor,
      propertyName,
      options: {
        message: `Each ${variableName} entry must be an HTTP(S) origin (scheme://host[:port]) or a single leading-wildcard-label origin with a valid port, without paths, queries, or fragments`,
        ...validationOptions,
      },
      validator: {
        validate: (value: unknown) =>
          Array.isArray(value) && value.every(isImageOriginEntry),
      },
    });
  };
