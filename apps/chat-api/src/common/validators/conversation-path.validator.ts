import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import { decodeSegment, isDotSegment } from './dial-core-rules';

/**
 * Returns `true` when `value` is a non-empty string none of whose segments is
 * `.` or `..`, either as written or once decoded (`%2e%2e`). A conversation
 * path embeds the title of the first message, so dots inside a segment
 * (`Hi... there`) stay valid and only a whole dot segment is traversal
 * (GitHub #9600).
 *
 * The path is plain text, decoded once from the listed id, so a segment is not
 * split on a decoded `%2F` again: a scheduled run of a task named
 * `src/../lib`, stored as `gpt-4o__src%2F..%2Flib__r1`, is one file name.
 * Regular conversation paths are encoded once without decoding first, so such a
 * segment reaches DIAL Core as `src%252F..%252Flib`. A project locator cannot
 * carry `%` at all (`isValidDialEntityName`, `isSafeDialPathSegment`), so a
 * path with one is never handed to the project store's decode-first encoding.
 * @param value - candidate conversation path
 */
export const isConversationPath = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;

  return !value
    .split('/')
    .some(
      (segment) =>
        isDotSegment(segment) || isDotSegment(decodeSegment(segment)),
    );
};

export const CONVERSATION_PATH_VALIDATION_MESSAGE =
  'path contains invalid characters';

/** class-validator decorator for {@link isConversationPath}. */
export const IsConversationPath = (validationOptions?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isConversationPath',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isConversationPath,
        defaultMessage(_args?: ValidationArguments) {
          return CONVERSATION_PATH_VALIDATION_MESSAGE;
        },
      },
    });
  };
};
