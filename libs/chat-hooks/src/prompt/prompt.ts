/** Why a prompt-editor field failed client-side validation. */
export enum PromptFieldError {
  /** The field is required and was left empty. */
  Required = 'required',
  /** The value exceeds the backend's length limit for the field. */
  TooLong = 'tooLong',
  /** The name contains a character the backend's resource-name rule rejects, or is `.` or `..`. */
  InvalidName = 'invalidName',
  /** The backend reported an existing prompt or folder at the target path. */
  Conflict = 'conflict',
}

/*
 * Mirrors the BFF's resource-name rule for a new name
 * (`isValidDialResourceName` in
 * `apps/chat-api/src/common/validators/dial-entity-name.validator.ts`) and has
 * the shape of `validateProjectName`. The characters equal
 * `PROHIBITED_CONVERSATION_NAME_CHARS_RE` from `@epam/ai-dial-chat-shared`
 * plus `?` and `#` (a prompt id is raw, and every id rule rejects those two, so
 * a prompt named with one could not be addressed) and the control and
 * bidi-override characters the BFF also rejects; they are spelled out here because this module ships in the `./utils` entry, which
 * must load without `chat-shared`. `tests/prompt.spec.ts` pins them together.
 */
const PROMPT_NAME_FORBIDDEN_CHARS_RE = /[\t":;/\\,={}%&?#]/;
const PROMPT_NAME_CONTROL_OR_BIDI_RE =
  /[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;

/*
 * These equal `ENTITY_*_MAX_LENGTH` from `@epam/ai-dial-chat-shared` but are
 * spelled out rather than imported: this module ships in the `./utils` entry,
 * which must load without `chat-shared` installed (the cold-load probes
 * enforce it). `tests/prompt.spec.ts` pins them to the shared constants.
 */

/** Maximum name length in characters; the byte limit below is the one the backend enforces. */
export const PROMPT_NAME_MAX_LENGTH = 256;

/** Maximum UTF-8 bytes of a name accepted by `CreatePromptDto.name`. */
export const PROMPT_NAME_MAX_BYTES = 255;

/** Maximum description length accepted by `CreatePromptDto.description`. */
export const PROMPT_DESCRIPTION_MAX_LENGTH = 2000;

/** Maximum body length accepted by `CreatePromptDto.content`. */
export const PROMPT_CONTENT_MAX_LENGTH = 50000;

/** How close to a length limit the remaining-characters counter starts announcing. */
export const PROMPT_COUNTER_ANNOUNCE_THRESHOLD = 10;

const utf8ByteLength = (value: string): number =>
  new TextEncoder().encode(value).length;

/**
 * Validates a prompt or folder name against the backend's resource-name rule,
 * so the form rejects early. The name is trimmed first, because the editor
 * trims it before sending. Returns `null` for a valid name.
 * @param name - the name as typed
 */
export const validatePromptName = (name: string): PromptFieldError | null => {
  const trimmed = name.trim();
  if (trimmed.length === 0) return PromptFieldError.Required;
  if (utf8ByteLength(trimmed) > PROMPT_NAME_MAX_BYTES) {
    return PromptFieldError.TooLong;
  }
  if (
    PROMPT_NAME_FORBIDDEN_CHARS_RE.test(trimmed) ||
    PROMPT_NAME_CONTROL_OR_BIDI_RE.test(trimmed)
  ) {
    return PromptFieldError.InvalidName;
  }
  if (trimmed === '.' || trimmed === '..') return PromptFieldError.InvalidName;
  return null;
};

/**
 * Tells whether the name in the form is still the name the prompt is stored
 * under. Such a name is neither validated nor sent on save: an older client
 * may have written it under a looser rule than the one for new names, and an
 * edit that leaves it alone must not be rejected because of it. Surrounding
 * whitespace is ignored on both sides, as the editor trims before sending.
 * @param name - the name as typed
 * @param storedName - the name the prompt has today, or `undefined` when creating
 */
export const isUnchangedPromptName = (
  name: string,
  storedName: string | undefined,
): boolean => storedName != null && name.trim() === storedName.trim();

/** Validates a prompt description; an empty description is valid. */
export const validatePromptDescription = (
  description: string,
): PromptFieldError | null =>
  description.length > PROMPT_DESCRIPTION_MAX_LENGTH
    ? PromptFieldError.TooLong
    : null;

/** Validates a prompt body: required, and within the backend's length limit. */
export const validatePromptContent = (
  content: string,
): PromptFieldError | null => {
  if (content.trim().length === 0) return PromptFieldError.Required;
  if (content.length > PROMPT_CONTENT_MAX_LENGTH) {
    return PromptFieldError.TooLong;
  }
  return null;
};

/** Field errors of a prompt form, keyed by field. */
export interface PromptFieldErrors {
  /** Error of the name field. */
  name?: PromptFieldError;
  /** Error of the description field. */
  description?: PromptFieldError;
  /** Error of the prompt body field. */
  content?: PromptFieldError;
}

/** The validator of each prompt form field. */
export const PROMPT_FIELD_VALIDATORS: Record<
  keyof PromptFieldErrors,
  (value: string) => PromptFieldError | null
> = {
  name: validatePromptName,
  description: validatePromptDescription,
  content: validatePromptContent,
};

/**
 * Returns the characters left before a limit, or `null` while still further
 * away than the announce threshold — a counter that fires on every keystroke
 * is unusable noise in a live region.
 */
export const getRemainingCharacters = (
  value: string,
  maxLength: number,
): number | null => {
  const remaining = maxLength - value.length;
  return remaining <= PROMPT_COUNTER_ANNOUNCE_THRESHOLD ? remaining : null;
};

/** Joins a folder path and a prompt name into the DIAL prompt path used as an id. */
export const buildPromptPath = (folderId: string, name: string): string =>
  folderId ? `${folderId}/${name}` : name;
