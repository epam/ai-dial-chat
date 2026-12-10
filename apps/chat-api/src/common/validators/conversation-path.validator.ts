import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';
import { hasDotSegment } from './dial-core-rules';

/**
 * Returns `true` when `value` is a non-empty string with no `.` or `..` path
 * segment, raw or percent-encoded. A conversation path embeds the title of the
 * first message, so dots inside a segment (`Hi... there`) stay valid and only
 * a whole dot segment is traversal (GitHub #9600). Segments are decoded
 * because `encodeDialResourcePath` would turn `%2e%2e` into `..`.
 * @param value - candidate conversation path
 */
export const isConversationPath = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;

  return !hasDotSegment(value);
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
