import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

/*
 * Characters unsafe in a name this application writes. This is the
 * application's own rule for NEW names, deliberately stricter than DIAL Core,
 * which rejects only `/ { } "` and characters up to 0x1F in a path segment
 * (`ResourceDescriptorFactory.INVALID_FILE_NAME_CHARS` in `ai-dial-core`).
 * Three groups:
 *
 *   1. `:;,=/{}%&\"` plus the backslash. It must stay in sync with
 *      `NOT_ALLOWED_SYMBOLS` in `@epam/ai-dial-ui-kit` and with
 *      `PROHIBITED_CONVERSATION_NAME_CHARS_RE` in `libs/chat-shared`, which is
 *      what the rename input applies on the client. Leaving the backslash out
 *      let a LaTeX-style first prompt (`\frac{1}{1+x}`) produce a title Core
 *      rejects with 400 on every later read, delete and export, stranding the
 *      conversation.
 *   2. Tab, which the client-side list also strips.
 *   3. The null byte and the Unicode bidi codepoints that can spoof
 *      filenames (CWE-116). Backend-only hardening -- the client list does
 *      not carry these, so the two lists are equal only on groups 1 and 2.
 *
 * This backend copy is duplicated rather than imported because `chat-shared`
 * is a browser/React library that a Nest process must not pull in; the tests
 * in `conversations/tests/conversation-naming.spec.ts` pin the two lists
 * together. The regex is global so callers can `replace` every match; use
 * `isValidDialEntityName` for a stateless test.
 */
export const DIAL_ENTITY_NAME_FORBIDDEN_CHARS_RE =
  /[:;,=/\\{}%&"\t\0‎‏‪-‮⁦-⁩]/gu;

/** Upper bound of a DIAL resource name, in UTF-8 bytes. */
export const DIAL_ENTITY_NAME_MAX_BYTES = 255;

/*
 * Bytes a jclouds `filesystem` blob store adds to a file name: it first
 * writes `<name>-<uuid>` as a temporary file, then renames it.
 */
const FILESYSTEM_TEMP_SUFFIX_BYTES = 37;

/**
 * Upper bound, in UTF-8 bytes, of a file name the backend composes for DIAL
 * Core to store (such as `{deploymentKey}__{title}__{uuid}`). Linux file
 * systems cap one path segment at 255 bytes, and DIAL Core's default
 * `filesystem` storage provider needs 37 of them for its temporary file, so a
 * longer name fails with "Filename too long" when Core syncs the resource.
 */
export const DIAL_STORED_FILE_NAME_MAX_BYTES =
  DIAL_ENTITY_NAME_MAX_BYTES - FILESYSTEM_TEMP_SUFFIX_BYTES;

/** Path segments that are never a name. */
const DOT_SEGMENTS = new Set(['.', '..']);

/*
 * Names DIAL Core reserves for complex resources (projects, skills) in
 * `ComplexResourceService.RESERVED_NAMES`. A simple resource such as a prompt
 * is not served by that service, so these names stay valid for it.
 */
const COMPLEX_RESOURCE_RESERVED_NAMES = new Set([
  'v',
  'files',
  '.dial-resource',
  '.dial-folder',
]);

/** Names DIAL Core reserves for its own markers and segments. */
const RESERVED_NAMES = new Set([
  ...DOT_SEGMENTS,
  ...COMPLEX_RESOURCE_RESERVED_NAMES,
]);

const FORBIDDEN_CHAR_TEST_RE = new RegExp(
  DIAL_ENTITY_NAME_FORBIDDEN_CHARS_RE.source,
  'u',
);
const CONTROL_CHAR_RE = /\p{Cc}/u;

const isValidNameSegment = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value.trim() !== value) return false;
  if (Buffer.byteLength(value, 'utf8') > DIAL_ENTITY_NAME_MAX_BYTES) {
    return false;
  }
  if (FORBIDDEN_CHAR_TEST_RE.test(value) || CONTROL_CHAR_RE.test(value)) {
    return false;
  }
  return !DOT_SEGMENTS.has(value);
};

/*
 * A resource name becomes part of a raw, unencoded resource id
 * (`prompts/{bucket}/{path}`), and `isDialResourceId` rejects a literal `?` or
 * `#` there because they would start a query or fragment. A name with either
 * would be created and then could not be read, updated, moved or deleted.
 */
const ID_RESERVED_CHARS_RE = /[?#]/;

/**
 * Returns `true` when `value` can be used verbatim as the name of a new DIAL
 * resource segment whose id is raw, such as a prompt or prompt folder:
 * non-empty, no surrounding whitespace, at most `DIAL_ENTITY_NAME_MAX_BYTES`
 * UTF-8 bytes, no forbidden or control character (so no `/`), no `?` or `#`
 * (every id rule rejects them, so such a resource could not be addressed), and
 * not `.` or `..`. Names Core reserves for complex resources are allowed; see
 * {@link isValidDialEntityName}.
 */
export const isValidDialResourceName = (value: unknown): value is string =>
  isValidNameSegment(value) && !ID_RESERVED_CHARS_RE.test(value);

/**
 * Returns `true` when `value` is a valid name for a complex resource such as
 * a project or skill: the name rule plus the names DIAL Core reserves for
 * complex resources (`v`, `files`, `.dial-resource`, `.dial-folder`). Unlike
 * {@link isValidDialResourceName} it allows `?` and `#`, because the id of a
 * complex resource is validated segment by segment.
 */
export const isValidDialEntityName = (value: unknown): value is string =>
  isValidNameSegment(value) && !COMPLEX_RESOURCE_RESERVED_NAMES.has(value);

/*
 * A stored file name is not a user-entered name: a conversation file is
 * `{deploymentId}__{title}__{uuid}`, and deployment ids carry characters the
 * entity-name rule forbids (e.g. the `:` of `…-v1:0`). So a path segment is
 * checked only for what could escape or corrupt the path: separators, `%`
 * (the path is decoded before it is re-encoded), control and bidi characters.
 */
/**
 * Upper bound of one stored path segment, in UTF-8 bytes. New conversation
 * file names fit `DIAL_STORED_FILE_NAME_MAX_BYTES`, but older ones wrap a
 * title of up to `DIAL_ENTITY_NAME_MAX_BYTES` in the deployment id and a
 * UUID, and a chat stored on a provider without the file-system limit must
 * stay readable.
 */
export const DIAL_PATH_SEGMENT_MAX_BYTES = 1024;

const PATH_SEGMENT_FORBIDDEN_CHAR_RE = /[/\\%\0‎‏‪-‮⁦-⁩]/u;

/**
 * Returns `true` when `value` is safe as one segment of a DIAL resource path:
 * non-empty, no surrounding whitespace, at most `DIAL_PATH_SEGMENT_MAX_BYTES`
 * UTF-8 bytes, no separator, `%`, control or bidi character, and not a
 * Core-reserved name (so no traversal).
 */
export const isSafeDialPathSegment = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value.trim() !== value) return false;
  if (Buffer.byteLength(value, 'utf8') > DIAL_PATH_SEGMENT_MAX_BYTES) {
    return false;
  }
  if (
    PATH_SEGMENT_FORBIDDEN_CHAR_RE.test(value) ||
    CONTROL_CHAR_RE.test(value)
  ) {
    return false;
  }
  return !RESERVED_NAMES.has(value);
};

/** class-validator decorator for {@link isSafeDialPathSegment}. */
export const IsSafeDialPathSegment = (
  validationOptions?: ValidationOptions,
) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isSafeDialPathSegment',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isSafeDialPathSegment,
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property ?? propertyName} must be 1-${DIAL_PATH_SEGMENT_MAX_BYTES} UTF-8 bytes with no surrounding whitespace, path separator, %, control character, and must not be a reserved name`;
        },
      },
    });
  };
};

/** Upper bound of a stored relative path (segments joined by `/`), in UTF-8 bytes. */
export const DIAL_RELATIVE_PATH_MAX_BYTES = 4096;

/**
 * Returns `true` when `value` is a relative DIAL resource path of at most
 * `DIAL_RELATIVE_PATH_MAX_BYTES` UTF-8 bytes whose every `/`-separated
 * segment passes {@link isSafeDialPathSegment}.
 */
export const isSafeDialRelativePath = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (Buffer.byteLength(value, 'utf8') > DIAL_RELATIVE_PATH_MAX_BYTES) {
    return false;
  }
  return value.split('/').every(isSafeDialPathSegment);
};

/** class-validator decorator for {@link isSafeDialRelativePath}. */
export const IsSafeDialRelativePath = (
  validationOptions?: ValidationOptions,
) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isSafeDialRelativePath',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isSafeDialRelativePath,
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property ?? propertyName} must be a relative path of at most ${DIAL_RELATIVE_PATH_MAX_BYTES} UTF-8 bytes whose every segment is 1-${DIAL_PATH_SEGMENT_MAX_BYTES} UTF-8 bytes with no surrounding whitespace, backslash, %, control character, and is not a reserved name`;
        },
      },
    });
  };
};

const DIAL_NAME_VALIDATION_MESSAGE_BASE =
  `must be 1-${DIAL_ENTITY_NAME_MAX_BYTES} UTF-8 bytes with no surrounding ` +
  'whitespace, control characters, or any of : ; , = / \\ { } % & "';

export const DIAL_ENTITY_NAME_VALIDATION_MESSAGE = `${DIAL_NAME_VALIDATION_MESSAGE_BASE}, and must not be a reserved name`;

/** class-validator decorator for {@link isValidDialEntityName}. */
export const IsDialEntityName = (validationOptions?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isDialEntityName',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isValidDialEntityName,
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property ?? propertyName} ${DIAL_ENTITY_NAME_VALIDATION_MESSAGE}`;
        },
      },
    });
  };
};

export const DIAL_RESOURCE_NAME_VALIDATION_MESSAGE =
  `must be 1-${DIAL_ENTITY_NAME_MAX_BYTES} UTF-8 bytes with no surrounding ` +
  'whitespace, control characters, or any of : ; , = / \\ { } % & " ? #, and must not be . or ..';

/** OpenAPI description of the `isValidDialResourceName` rule, shared by every DTO field that uses it. */
export const DIAL_RESOURCE_NAME_DESCRIPTION = `At most ${DIAL_ENTITY_NAME_MAX_BYTES} UTF-8 bytes, no leading or trailing whitespace, and none of : ; , = / \\ { } % & " ? # or control characters; not . or ..`;

/** class-validator decorator for {@link isValidDialResourceName}. */
export const IsDialResourceName = (validationOptions?: ValidationOptions) => {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isDialResourceName',
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate: isValidDialResourceName,
        defaultMessage(args?: ValidationArguments) {
          return `${args?.property ?? propertyName} ${DIAL_RESOURCE_NAME_VALIDATION_MESSAGE}`;
        },
      },
    });
  };
};
