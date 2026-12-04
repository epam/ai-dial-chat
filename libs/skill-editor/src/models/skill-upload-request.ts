import type { SkillFileUploadMode } from '../types/skill-file-upload-mode';
import type { SkillFileSourceEntry } from './skill-editor-props';

/** What the upload dialog was last opened for. */
export interface UploadRequest {
  /** Whether the dialog stages device files or an archive. */
  mode: SkillFileUploadMode;
  /** Folder the staged files land in; `''` for the root. */
  targetFolderPath: string;
  /** Files staged when the dialog opens, e.g. from a surface drop. */
  initialFiles?: File[];
  /** Entries staged when the dialog opens, e.g. from a file-system pick. */
  initialEntries?: SkillFileSourceEntry[];
}
