import * as chatHooks from '@epam/ai-dial-chat-hooks/conversation';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { filesApi } from '../../../server-api/api-client';
import { useAttachmentUpload } from '../useAttachmentUpload';

vi.mock('@epam/ai-dial-chat-hooks/conversation', () => ({
  useAttachmentUpload: vi.fn(),
}));
vi.mock('../../../server-api/api-client', () => ({
  filesApi: { uploadFile: vi.fn() },
}));

describe('useAttachmentUpload', () => {
  it('adds the configured files client and returns the lib result', () => {
    const libResult = { handleUploadAttachment: vi.fn() };
    vi.mocked(chatHooks.useAttachmentUpload).mockReturnValue(libResult);
    const onNetworkError = vi.fn();

    const { result } = renderHook(() =>
      useAttachmentUpload({ bucket: 'bucket-1', onNetworkError }),
    );

    expect(chatHooks.useAttachmentUpload).toHaveBeenCalledWith({
      bucket: 'bucket-1',
      onNetworkError,
      filesApi,
    });
    expect(result.current).toBe(libResult);
  });
});
