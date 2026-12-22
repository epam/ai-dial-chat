import {
  type Attachment,
  getAttachmentTypeFromMime,
  inferMimeTypeFromPath,
  RequestStatus,
} from '@epam/ai-dial-chat-shared';
import type {
  ProjectContextFile,
  StoredProjectContextFile,
} from '../models/project-context-file';
import type { ProjectCreateFormErrors } from '../models/project-create-form-props';
import { ContextFileRejection } from '../types/context-file-rejection';
import { validateProjectName } from './project-name';

/** Limits a batch of incoming context files is checked against. */
export interface ContextFileLimits {
  /** Lower-case extensions, without a dot. */
  allowedExtensions: string[];
  /** Maximum size of one file, in bytes. */
  maxFileBytes: number;
  /** Maximum combined size of all context files, in bytes. */
  maxTotalBytes: number;
  /** Maximum final count when supplied by the host. */
  maxFiles?: number;
}

/** Options of {@link checkContextFiles}: the limits, plus the files a content check already failed. */
export interface ContextFileCheckOptions extends ContextFileLimits {
  /**
   * Incoming files whose content does not match their extension, as
   * {@link findInvalidContentFiles} resolves them. Each is rejected with
   * `InvalidContent` and uses up none of the count or capacity.
   */
  invalidContent?: ReadonlySet<File>;
}

/** One rejected incoming file. */
export interface RejectedContextFile {
  name: string;
  reason: ContextFileRejection;
}

/** Result of {@link checkContextFiles}. */
export interface ContextFileCheck {
  /** Files to append, already shaped as staged attachments. */
  accepted: Attachment[];
  /** Files that were not added, in input order. */
  rejected: RejectedContextFile[];
}

/** Lower-case extension of `name`, or `''` when it has none. */
const getFileExtension = (name: string): string => {
  const dotIndex = name.lastIndexOf('.');
  return dotIndex > 0 ? name.slice(dotIndex + 1).toLowerCase() : '';
};

/** Whether a context file is already stored in the project rather than newly added. */
export const isStoredContextFile = (
  file: ProjectContextFile,
): file is StoredProjectContextFile => 'isStored' in file && file.isStored;

/**
 * The newly added (never a stored) context file a host context error names, while that error is set
 * and the file is still in the list; `undefined` otherwise. The form marks this card and disables Create
 * while it exists, and `useProjectDraft` keeps the error until it is gone, so both read one rule.
 */
export const findRejectedContextFile = (
  files: ProjectContextFile[],
  errors: Pick<ProjectCreateFormErrors, 'context' | 'contextFileName'>,
): ProjectContextFile | undefined =>
  errors.context && errors.contextFileName != null
    ? files.find(
        (file) =>
          !isStoredContextFile(file) && file.name === errors.contextFileName,
      )
    : undefined;

/** Size of one context file in bytes: the stored size, or the added `File`'s size. */
const getContextFileSize = (file: ProjectContextFile): number =>
  isStoredContextFile(file) ? file.size : file.file.size;

/** Sum of the sizes of every context file, stored or newly added, in bytes. */
export const getContextFilesSize = (files: ProjectContextFile[]): number =>
  files.reduce((total, file) => total + getContextFileSize(file), 0);

let nextContextFileId = 0;
const createContextFileId = (): string => {
  nextContextFileId += 1;
  return `project-context-${Date.now()}-${nextContextFileId}`;
};

const toAttachment = (file: File): Attachment => {
  const contentType =
    file.type || inferMimeTypeFromPath(file.name) || 'application/octet-stream';
  return {
    id: createContextFileId(),
    name: file.name,
    contentType,
    type: getAttachmentTypeFromMime(contentType),
    status: RequestStatus.Idle,
    file,
  };
};

const getRejection = (
  file: File,
  takenNames: Set<string>,
  runningTotal: number,
  fileCount: number,
  limits: ContextFileCheckOptions,
): ContextFileRejection | null => {
  if (limits.invalidContent?.has(file)) {
    return ContextFileRejection.InvalidContent;
  }
  if (
    validateProjectName(file.name) != null ||
    file.name.trim() !== file.name
  ) {
    return ContextFileRejection.InvalidName;
  }
  if (!limits.allowedExtensions.includes(getFileExtension(file.name))) {
    return ContextFileRejection.UnsupportedType;
  }
  if (takenNames.has(file.name)) return ContextFileRejection.Duplicate;
  if (file.size > limits.maxFileBytes) return ContextFileRejection.TooLarge;
  if (runningTotal + file.size > limits.maxTotalBytes) {
    return ContextFileRejection.CapacityExceeded;
  }
  if (limits.maxFiles != null && fileCount >= limits.maxFiles) {
    return ContextFileRejection.TooManyFiles;
  }
  return null;
};

/**
 * Splits incoming files into those that can be added to `existing` and those
 * that cannot, with the same rules `POST /api/v1/projects` enforces: an
 * allowed extension, the per-file size, the running total against the
 * capacity, a unique name (against `existing` and earlier files in the same
 * batch), and a valid DIAL name. A file in `invalidContent` is rejected
 * first, before any limit, so it never uses up the budget of the files after
 * it. Pure — the caller appends `accepted`.
 */
export const checkContextFiles = (
  incoming: File[],
  existing: ProjectContextFile[],
  limits: ContextFileCheckOptions,
): ContextFileCheck => {
  const takenNames = new Set(existing.map((attachment) => attachment.name));
  let runningTotal = getContextFilesSize(existing);
  const accepted: Attachment[] = [];
  const rejected: RejectedContextFile[] = [];

  for (const file of incoming) {
    const reason = getRejection(
      file,
      takenNames,
      runningTotal,
      existing.length + accepted.length,
      limits,
    );
    if (reason != null) {
      rejected.push({ name: file.name, reason });
      continue;
    }
    takenNames.add(file.name);
    runningTotal += file.size;
    accepted.push(toAttachment(file));
  }

  return { accepted, rejected };
};

const CONTENT_SNIFF_BYTES = 8192;
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]; // PK\x03\x04

const startsWith = (bytes: Uint8Array, signature: number[]): boolean =>
  bytes.length >= signature.length &&
  signature.every((byte, index) => bytes[index] === byte);

/*
 * The content rules of the built-in context types — the same ones the BFF's
 * `ProjectsCreateService` applies through `SIGNATURE_CHECKS` on create and
 * save. The BFF cannot share code with this lib (module boundaries), so change
 * both together. CSV has
 * no magic number, so its check only rejects binary content (a NUL byte in the
 * first 8 KiB). Any other extension passes.
 */
const CONTENT_CHECKS: Record<string, (bytes: Uint8Array) => boolean> = {
  pdf: (bytes) => startsWith(bytes, PDF_SIGNATURE),
  xlsx: (bytes) => startsWith(bytes, ZIP_SIGNATURE),
  csv: (bytes) => !bytes.includes(0),
};

const hasValidContent = async (file: File): Promise<boolean> => {
  const check = CONTENT_CHECKS[getFileExtension(file.name)];
  if (!check) return true;
  try {
    return check(
      new Uint8Array(await file.slice(0, CONTENT_SNIFF_BYTES).arrayBuffer()),
    );
  } catch {
    return false;
  }
};

/**
 * Resolves to the files, in input order, whose first bytes do not match their
 * `.pdf`, `.xlsx` or `.csv` extension; a file that cannot be read counts as
 * invalid, and every other extension passes.
 */
export const findInvalidContentFiles = async (
  files: File[],
): Promise<File[]> => {
  const results = await Promise.all(files.map(hasValidContent));
  return files.filter((_, index) => !results[index]);
};

/** Context files whose name contains the trimmed `query`, case-insensitively; every file for a blank query. */
export const filterContextFileItems = <T extends { name: string }>(
  files: T[],
  query: string,
): T[] => {
  const needle = query.trim().toLowerCase();
  if (needle === '') return files;
  return files.filter((file) => file.name.toLowerCase().includes(needle));
};
