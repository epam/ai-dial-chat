import { ProjectCreateErrorCode } from '@epam/ai-dial-chat-api-client';
import { ContextFileRejection } from '@epam/ai-dial-projects';

/** Why the BFF rejected a project create or edit, as the form explains it. */
export enum ProjectFormErrorReason {
  NameTaken = 'name-taken',
  NameInvalid = 'name-invalid',
  TooManyFiles = 'too-many-files',
  FilesRejected = 'files-rejected',
  UnknownFile = 'unknown-file',
}

/** The project form field a rejection belongs to. */
export enum ProjectFormErrorField {
  Name = 'name',
  Context = 'context',
}

/** The context file a rejection names, and why the form would reject it. */
export interface ProjectFormErrorFile {
  /** The rejected context file's name, from the BFF's `field`. */
  name: string;
  /** Why that file was rejected, in the form's own terms. */
  rejection: ContextFileRejection;
}

/** Where a rejected create or edit request's message goes on the project form. */
export interface ProjectFormError {
  /** Field the message is shown under. */
  field: ProjectFormErrorField;
  /** Why the request was rejected; the host resolves the message. */
  reason: ProjectFormErrorReason;
  /** The context file the rejection names, when the BFF named one. */
  file?: ProjectFormErrorFile;
}

/** What the BFF said a rejection is about, and the extensions the form allows. */
export interface ProjectFormErrorOptions {
  /** The error body's `field`: `'name'`, or the context file name of a file rejection. */
  field?: string;
  /** Lower-case extensions, without a dot, that the form allows. */
  allowedExtensions?: string[];
}

const FIELD_ERRORS: Partial<Record<string, ProjectFormError>> = {
  [ProjectCreateErrorCode.NameTaken]: {
    field: ProjectFormErrorField.Name,
    reason: ProjectFormErrorReason.NameTaken,
  },
  [ProjectCreateErrorCode.InvalidName]: {
    field: ProjectFormErrorField.Name,
    reason: ProjectFormErrorReason.NameInvalid,
  },
  [ProjectCreateErrorCode.TooManyFiles]: {
    field: ProjectFormErrorField.Context,
    reason: ProjectFormErrorReason.TooManyFiles,
  },
  [ProjectCreateErrorCode.UnsupportedFileType]: {
    field: ProjectFormErrorField.Context,
    reason: ProjectFormErrorReason.FilesRejected,
  },
  [ProjectCreateErrorCode.FileTooLarge]: {
    field: ProjectFormErrorField.Context,
    reason: ProjectFormErrorReason.FilesRejected,
  },
  [ProjectCreateErrorCode.CapacityExceeded]: {
    field: ProjectFormErrorField.Context,
    reason: ProjectFormErrorReason.FilesRejected,
  },
  [ProjectCreateErrorCode.InvalidFileName]: {
    field: ProjectFormErrorField.Context,
    reason: ProjectFormErrorReason.FilesRejected,
  },
  [ProjectCreateErrorCode.DuplicateFileName]: {
    field: ProjectFormErrorField.Context,
    reason: ProjectFormErrorReason.FilesRejected,
  },
  [ProjectCreateErrorCode.UnknownFile]: {
    field: ProjectFormErrorField.Context,
    reason: ProjectFormErrorReason.UnknownFile,
  },
};

/* Rejection codes whose `field` is the name of the rejected context file. */
const FILE_REJECTIONS: Partial<Record<string, ContextFileRejection>> = {
  [ProjectCreateErrorCode.UnsupportedFileType]:
    ContextFileRejection.UnsupportedType,
  [ProjectCreateErrorCode.FileTooLarge]: ContextFileRejection.TooLarge,
  [ProjectCreateErrorCode.InvalidFileName]: ContextFileRejection.InvalidName,
  [ProjectCreateErrorCode.DuplicateFileName]: ContextFileRejection.Duplicate,
};

const getFileExtension = (name: string): string => {
  const dotIndex = name.lastIndexOf('.');
  return dotIndex > 0 ? name.slice(dotIndex + 1).toLowerCase() : '';
};

const getFileRejection = (
  code: string,
  fileName: string,
  allowedExtensions: string[],
): ContextFileRejection | undefined => {
  const rejection = FILE_REJECTIONS[code];
  /* The BFF reports a content mismatch as an unsupported type; an allowed extension means the content failed. */
  if (
    rejection === ContextFileRejection.UnsupportedType &&
    allowedExtensions.includes(getFileExtension(fileName))
  ) {
    return ContextFileRejection.InvalidContent;
  }
  return rejection;
};

/**
 * Returns the form field and reason a `ProjectCreateErrorCode` maps to, plus
 * the rejected file and its `ContextFileRejection` when the BFF named one in
 * `field`, or `null` when the rejection belongs in a toast.
 */
export const getProjectFormError = (
  code: string | undefined,
  { field, allowedExtensions = [] }: ProjectFormErrorOptions = {},
): ProjectFormError | null => {
  const error = code != null ? FIELD_ERRORS[code] : undefined;
  if (!error || code == null) return null;
  const fileName = field && field !== 'name' ? field : undefined;
  const fileRejection = fileName
    ? getFileRejection(code, fileName, allowedExtensions)
    : undefined;
  return fileName && fileRejection
    ? { ...error, file: { name: fileName, rejection: fileRejection } }
    : error;
};
