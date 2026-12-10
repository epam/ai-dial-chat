import { registerDecorator, type ValidationOptions } from 'class-validator';
import { safeDecodeURIComponent } from '../utils/uri';

/* eslint-disable-next-line no-control-regex */
const CONTROL_CHARACTERS = /[\u0000-\u001f]/;
const FORBIDDEN_CHARACTERS = /[{}"\\]/;

/**
 * Returns `true` when `value` is a plain-text path to an existing DIAL Core
 * folder or file (a publish target, a file to read or list) that DIAL Core
 * accepts: it does not start with `/`, has no `.` or `..` segment (raw or
 * percent-encoded) and no control character, `{`, `}`, `"` or `\`. Unlike
 * `IsValidFilePath`, which guards file transfer query strings, it allows
 * folder names such as `AI & Data`: DIAL Core only rejects `/ { } "`, control
 * characters and dot segments, and the folder travels in a JSON body or an
 * encoded query value.
 * @param value - candidate path
 */
export const isDialCorePath = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  if (value.startsWith('/')) return false;
  if (CONTROL_CHARACTERS.test(value) || FORBIDDEN_CHARACTERS.test(value)) {
    return false;
  }

  return !value
    .split('/')
    .flatMap((segment) => safeDecodeURIComponent(segment).split('/'))
    .some((segment) => segment === '.' || segment === '..');
};

/** Message of the 400 answered when a path is refused. */
export const DIAL_CORE_PATH_VALIDATION_MESSAGE =
  'path must not start with /, contain a . or .. segment, or include control characters, {, }, " or \\';

/** class-validator decorator for {@link isDialCorePath}. */
export const IsDialCorePath = (validationOptions?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isDialCorePath',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isDialCorePath,
        defaultMessage() {
          return DIAL_CORE_PATH_VALIDATION_MESSAGE;
        },
      },
    });
  };
};
