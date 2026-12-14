import {
  useAttachmentUpload as useAttachmentUploadState,
  type UseAttachmentUploadParams,
  type UseAttachmentUploadResult,
} from '@epam/ai-dial-chat-hooks/conversation';
import { filesApi } from '../../server-api/api-client';

/** Parameters of the app's `useAttachmentUpload`: the lib's, without the client. */
export type AttachmentUploadParams = Omit<
  UseAttachmentUploadParams,
  'filesApi'
>;

/**
 * App-edge wrapper around the lib's `useAttachmentUpload`: supplies the app's
 * configured files client, so the composer never imports `server-api`.
 */
export const useAttachmentUpload = (
  params: AttachmentUploadParams,
): UseAttachmentUploadResult =>
  useAttachmentUploadState({ ...params, filesApi });
