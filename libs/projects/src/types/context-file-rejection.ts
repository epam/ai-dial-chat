/** Why {@link checkContextFiles} rejected a context file. */
export enum ContextFileRejection {
  /** Adding the file would exceed the configured count. */
  TooManyFiles = 'too-many-files',
  /** The extension is not in the allowed list. */
  UnsupportedType = 'unsupported-type',
  /** The file is larger than the per-file limit. */
  TooLarge = 'too-large',
  /** Adding the file would push the total over the capacity. */
  CapacityExceeded = 'capacity-exceeded',
  /** A file with the same name is already added. */
  Duplicate = 'duplicate',
  /** The file name is not a valid DIAL resource name. */
  InvalidName = 'invalid-name',
  /** The first bytes do not match the file's extension, e.g. a text file named `.pdf`. */
  InvalidContent = 'invalid-content',
}
