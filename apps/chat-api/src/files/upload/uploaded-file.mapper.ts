import type { UploadedDiskFile } from '../../http';
import type {
  StagedUploadFile,
  UploadedArchiveFile,
} from './files-upload.service';

/** Maps a part the HTTP edge staged to disk onto the file contract of `FilesUploadService`. */
export const toStagedUploadFile = (
  file: UploadedDiskFile,
): StagedUploadFile => ({
  path: file.path,
  size: file.size,
  mimetype: file.mimeType,
  originalname: file.originalName,
});

/** Maps a staged ZIP part onto the archive contract of `FilesArchiveUploadService`. */
export const toUploadedArchiveFile = (
  file: UploadedDiskFile,
): UploadedArchiveFile => ({
  path: file.path,
  size: file.size,
});
