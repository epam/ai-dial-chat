import {
  getProjectFormError,
  ProjectFormErrorField,
  ProjectFormErrorReason,
  type ProjectFormErrorOptions,
} from '@epam/ai-dial-chat-hooks/project';
import type {
  ProjectCreateFormErrors,
  ProjectCreateFormLabels,
} from '@epam/ai-dial-projects';
import { ProjectsI18nKeys } from '../constants/translation-keys';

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
 * Returns the project form errors a rejected create or save sets, or `null`
 * when the rejection belongs in a toast: a name error under Name; a named
 * file's per-file message from `fileRejections`, with `contextFileName` so its
 * card is marked; otherwise the translated message under Context.
 */
export const getProjectCreateFormErrors = (
  code: string | undefined,
  options: ProjectFormErrorOptions,
  fileRejections: ProjectCreateFormLabels['fileRejections'],
  translate: (key: ProjectsI18nKeys) => string,
): ProjectCreateFormErrors | null => {
  const error = getProjectFormError(code, options);
  if (!error) return null;
  const message = translate(REASON_MESSAGES[error.reason]);
  if (error.field === ProjectFormErrorField.Name) return { name: message };
  const fileMessage =
    error.file && fileRejections[error.file.rejection]?.(error.file.name);
  return fileMessage
    ? { context: fileMessage, contextFileName: error.file?.name }
    : { context: message, contextFileName: undefined };
};
