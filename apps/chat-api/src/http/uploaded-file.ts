/** What every parsed multipart part carries, whatever stored it. */
export interface UploadedPartMeta {
  fieldName: string;
  originalName: string;
  mimeType: string;
  size: number;
}

/** A part staged to a temporary file; the caller owns reading it while the handler runs. */
export interface UploadedDiskFile extends UploadedPartMeta {
  path: string;
}

/** A part held in memory. */
export interface UploadedMemoryFile extends UploadedPartMeta {
  buffer: Buffer;
}
