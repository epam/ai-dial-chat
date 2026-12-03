import { BUCKET_NAME_PATTERN } from '../../common/validators/bucket-name.pattern';

const BUCKET_NAME_BODY = BUCKET_NAME_PATTERN.source.replace(/^\^|\$$/g, '');

/*
 * Prefix of a full prompt resource id: `prompts/{bucket}/{path}`, the same
 * shape every other resource type (`applications/`, `toolsets/`,
 * `conversations/`, `skills/`) already exposes as its one identity field.
 * It only checks that shape; the rest of the id is validated by
 * `@IsDialResourceId()` (`common/validators/dial-resource-id.validator.ts`),
 * which rejects empty, `.` and `..` segments (a `.`/`..` bucket included).
 * The bucket segment is built from `BUCKET_NAME_PATTERN`.
 */
export const PROMPT_ID_PREFIX_PATTERN = new RegExp(
  `^prompts/${BUCKET_NAME_BODY}/.`,
);

export const PROMPT_ID_VALIDATION_MESSAGE =
  'id must be a full prompt resource path (prompts/{bucket}/{path}) with a valid bucket and safe path segments';
