/*
 * The shape of a `skills/{bucket}/{path}` DIAL Core resource URL, the form
 * `parseSkillResourceUrl` accepts and the form the frontend uses as a skill
 * catalog item's id: a bucket of letters, digits, `_`, `.` and `-`, then a
 * non-empty path. Pair it with `IsPlainDialResourceId`: the url is built from
 * the decoded names Core returns (`skills/b/C# Expert`), and every consumer
 * encodes it before it reaches Core. That validator refuses dot, empty and
 * trailing-slash segments (a skill is an item, never a grouping folder) and the
 * characters DIAL Core refuses, and accepts the rest of what Core allows in a
 * name (`&`, `:`, `,`, `#`, `?`, spaces and so on).
 */
export const SKILL_RESOURCE_URL_PATTERN = /^skills\/[\w.-]+\/.+$/;

export const SKILL_RESOURCE_URL_VALIDATION_MESSAGE =
  'id must be a skills/{bucket}/{path} resource URL';
