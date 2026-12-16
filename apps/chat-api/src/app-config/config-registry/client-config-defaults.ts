/*
 * Registry defaults that the client-config mapper also needs as wrong-shape
 * fallbacks. Declaring each value here lets `config-registry.constants.ts` and
 * `client-config.mapper.ts` share it instead of repeating the literal.
 */

/** `asr.transcribeSizeLimitBytes`: 5 MiB. */
export const DEFAULT_TRANSCRIBE_SIZE_LIMIT_BYTES = 5 * 1024 * 1024;

/** `attachments.maxFileSizeBytes`: 512 MiB. */
export const DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES = 536_870_912;

/** `usageLimits.warningThresholdPercent`. */
export const DEFAULT_USAGE_LIMITS_WARNING_THRESHOLD_PERCENT = 75;

/** `publish.publicationFilterSources`. Copy it before handing it out. */
export const DEFAULT_PUBLICATION_FILTER_SOURCES: readonly string[] = [
  'title',
  'role',
  'dial_roles',
];
