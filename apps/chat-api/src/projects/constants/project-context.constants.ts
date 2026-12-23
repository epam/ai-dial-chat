/** Default project instruction limit in Unicode code points. */
export const DEFAULT_PROJECT_INSTRUCTIONS_MAX_LENGTH = 32_000;

/** Hard ceiling for project instruction limits. */
export const PROJECT_INSTRUCTIONS_MAX_LENGTH = 100_000;

/** Default `PROJECT_CONTEXT_FILE_MAX_BYTES`: 5 MiB per context file, DIAL Core's built-in per-file limit for projects. */
export const DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES = 5_242_880;

/** Default `PROJECT_CONTEXT_TOTAL_MAX_BYTES`: 63 MiB for all context files, leaving 1 MiB for `PROJECT.md` below DIAL Core's built-in 64 MiB project limit. */
export const DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES = 66_060_288;

/** Default `PROJECT_CONTEXT_ALLOWED_EXTENSIONS`. */
export const DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS = [
  'csv',
  'pdf',
  'xlsx',
];

/** One allowed extension: lower-case alphanumerics, no dot. */
export const PROJECT_CONTEXT_EXTENSION_PATTERN = /^[a-z0-9]{1,16}$/;

/** Default maximum number of context files on create and edit. */
export const DEFAULT_PROJECT_CONTEXT_MAX_FILES = 100;

/**
 * Parses `PROJECT_CONTEXT_ALLOWED_EXTENSIONS`: a comma-separated list,
 * trimmed, lower-cased, with a leading `.` stripped and empty entries
 * dropped. An unset or empty value yields the defaults. Entries are not
 * validated here — `EnvironmentVariables` rejects any that fail
 * `PROJECT_CONTEXT_EXTENSION_PATTERN`, so a bad list fails boot.
 */
export const parseProjectContextExtensions = (value: unknown): string[] => {
  if (Array.isArray(value)) return value as string[];
  if (value == null || value === '') {
    return [...DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS];
  }
  const parts = String(value)
    .split(',')
    .map((part) => part.trim().toLowerCase().replace(/^\./, ''))
    .filter((part) => part.length > 0);
  return parts.length > 0
    ? parts
    : [...DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS];
};

/** Default maximum ZIP bytes buffered by one project snapshot read. */
export const DEFAULT_PROJECT_ARCHIVE_READ_MAX_BYTES = 64 * 1_048_576;

/*
 * `PROJECT.md` larger than this is treated as absent rather than inflated;
 * even 100,000 four-byte code points leave room for the frontmatter.
 */
export const PROJECT_MANIFEST_MAX_BYTES = 1_048_576;

/*
 * Archive snapshot reads one BFF process runs at once; a further read waits
 * for a slot (or for its own abort). Saves can retain the parsed archive
 * after the download and parse slot is released.
 * Downloads stream through and are not counted.
 */
export const PROJECT_ARCHIVE_READ_CONCURRENCY = 4;

/*
 * Whole-project writes (`PUT` and `DELETE`) a request makes at most. Core
 * conditions them on the aggregate ETag, which every project conversation
 * write changes; a `412` therefore re-reads the snapshot and writes again
 * while `contentVersion` still matches the caller's `If-Match`.
 */
export const PROJECT_WRITE_ATTEMPTS = 3;
