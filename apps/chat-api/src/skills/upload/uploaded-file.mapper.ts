import type { UploadedMemoryFile } from '../../http';
import type { UploadedSkillFile } from '../package/skills-package.service';

/** Maps a part the HTTP edge held in memory onto the file contract of the skill services. */
export const toUploadedSkillFile = (
  file: UploadedMemoryFile,
): UploadedSkillFile => ({
  buffer: file.buffer,
  mimetype: file.mimeType,
});

/** Maps the ordered memory parts of a multipart request; a request without any yields `[]`. */
export const toUploadedSkillFiles = (
  files: UploadedMemoryFile[] | undefined,
): UploadedSkillFile[] => (files ?? []).map(toUploadedSkillFile);
