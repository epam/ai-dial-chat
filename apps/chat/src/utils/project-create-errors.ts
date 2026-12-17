import {
  getProjectFormError,
  ProjectFormErrorField,
  ProjectFormErrorReason,
} from '@epam/ai-dial-chat-hooks/project';
import type {
  ContextFileRejection,
  ProjectCreateFormErrors,
  ProjectCreateFormLabels,
} from '@epam/ai-dial-projects';
import { ProjectsI18nKeys } from '../constants/translation-keys';

/** Where a rejected create request's message goes on the New project form. */
export interface ProjectCreateFieldError {
  field: ProjectFormErrorField;
  key: ProjectsI18nKeys;
  /** The context file the rejection names, when the BFF named one. */
  fileName?: string;
  /** Why that file was rejected; set together with `fileName`. */
  fileRejection?: ContextFileRejection;
}

/** What the BFF said a rejection is about, and the extensions the form allows. */
export interface ProjectCreateErrorContext {
  /** The error body's `field`. */
  field?: string;
  /** Lower-case extensions, without a dot, that the form allows. */
  allowedExtensions?: string[];
}

const REASON_MESSAGES: Record<ProjectFormErrorReason, ProjectsI18nKeys> = {
  [ProjectFormErrorReason.NameTaken]: ProjectsI18nKeys.CreateErrorNameTaken,
  [ProjectFormErrorReason.NameInvalid]: ProjectsI18nKeys.CreateErrorNameInvalid,
  [ProjectFormErrorReason.TooManyFiles]:
    ProjectsI18nKeys.CreateErrorTooManyFiles,
  [ProjectFormErrorReason.FilesRejected]:
    ProjectsI18nKeys.CreateErrorFilesRejected,
  [ProjectFormErrorReason.UnknownFile]: ProjectsI18nKeys.EditErrorUnknownFile,
};

/**
 * Returns the form field and message a `ProjectCreateErrorCode` maps to, with
 * the rejected file when the BFF named one, or `null` when the rejection
 * belongs in a toast instead.
 */
export const mapProjectCreateError = (
  code: string | undefined,
  context: ProjectCreateErrorContext = {},
): ProjectCreateFieldError | null => {
  const error = getProjectFormError(code, context);
  if (!error) return null;
  return {
    field: error.field,
    key: REASON_MESSAGES[error.reason],
    ...(error.fileName && error.fileRejection
      ? { fileName: error.fileName, fileRejection: error.fileRejection }
      : {}),
  };
};

/**
 * Returns the form errors a mapped rejection sets: a named file's per-file
 * message and name, otherwise the translated message under its field.
 */
export const buildProjectFormErrors = (
  error: ProjectCreateFieldError,
  fileRejections: ProjectCreateFormLabels['fileRejections'],
  translate: (key: ProjectsI18nKeys) => string,
): ProjectCreateFormErrors => {
  if (error.field === ProjectFormErrorField.Name) {
    return { name: translate(error.key) };
  }
  const fileMessage =
    error.fileName && error.fileRejection
      ? fileRejections[error.fileRejection]?.(error.fileName)
      : undefined;
  return fileMessage
    ? { context: fileMessage, contextFileName: error.fileName }
    : { context: translate(error.key), contextFileName: undefined };
};
