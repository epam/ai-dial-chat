import { registerDecorator, type ValidationOptions } from 'class-validator';
import { hasDotSegment, hasForbiddenNameChar } from './dial-core-rules';

/**
 * Returns `true` when `value` is a plain-text path to an existing DIAL Core
 * folder or file (a publish target, a file to read or list) that DIAL Core
 * accepts: it does not start with `/`, has no `.` or `..` segment (raw or
 * percent-encoded) and no control character, `{`, `}`, `"` or `\`.
 *
 * The value is plain text, not a URL: it may be empty (the bucket root), end
 * with `/`, and carry `& : ; , = ?`, `#` or a literal `%`, because the caller
 * percent-encodes it per segment before it reaches DIAL Core. Use
 * `isDialResourceId` for a full id in URL form.
 * @param value - candidate path
 */
export const isDialCorePath = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  if (value.startsWith('/')) return false;
  if (hasForbiddenNameChar(value)) return false;

  return !hasDotSegment(value);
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
