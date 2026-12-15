import * as chatHooksModuleSharing from '@epam/ai-dial-chat-hooks/sharing';
import { ShareLinkAccess, type SharePopoverProps } from '@epam/ai-dial-share';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ButtonsI18nKeys,
  ShareI18nKeys,
} from '../../../constants/translation-keys';
import { shareApi } from '../../../server-api/api-client';
import ShareConversationPopoverContainer from '../ShareConversationPopoverContainer';

const { mockSharePopover, mockT } = vi.hoisted(() => ({
  mockSharePopover: vi.fn((_props: SharePopoverProps) => null),
  mockT: vi.fn((key: string, _options?: Record<string, unknown>) => key),
}));

vi.mock('@epam/ai-dial-chat-hooks/sharing', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-hooks/sharing')>();
  return {
    ...actual,
    useShareLink: vi.fn(),
  };
});

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

vi.mock('@epam/ai-dial-share', () => ({
  ShareLinkAccess: { View: 'view', Edit: 'edit' },
  SharePopover: mockSharePopover,
}));

const mockUseShareLink = (
  overrides: Partial<
    ReturnType<typeof chatHooksModuleSharing.useShareLink>
  > = {},
) => {
  vi.mocked(chatHooksModuleSharing.useShareLink).mockReturnValue({
    data: undefined,
    isLoading: false,
    error: null,
    dependencies: undefined,
    dependencyError: undefined,
    setAccess: vi.fn(),
    ...overrides,
  });
};

describe('ShareConversationPopoverContainer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls useShareLink with the conversation path and wires the result to SharePopover', () => {
    mockUseShareLink({
      data: {
        url: 'https://example.com/conversations/share/path-1',
        expiresInDays: 3,
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-1"
        onClose={vi.fn()}
      />,
    );

    expect(chatHooksModuleSharing.useShareLink).toHaveBeenCalledWith(
      shareApi,
      'path-1',
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com/conversations/share/path-1',
        isLoading: false,
        error: null,
        access: [ShareLinkAccess.View],
        canEditAccess: false,
      }),
      undefined,
    );
  });

  it('passes no expiry note when the share link has no expiresInDays', () => {
    mockUseShareLink({
      data: {
        url: 'https://example.com/conversations/share/path-1',
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-1"
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com/conversations/share/path-1',
        labels: expect.objectContaining({ expiryNote: undefined }),
      }),
      undefined,
    );
    expect(mockT).not.toHaveBeenCalledWith(
      ShareI18nKeys.ExpiryNote,
      expect.anything(),
    );
  });

  it('builds the expiry note from the expiresInDays reported by DIAL Core', () => {
    mockUseShareLink({
      data: {
        url: 'https://example.com/conversations/share/path-1',
        expiresInDays: 7,
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-1"
        onClose={vi.fn()}
      />,
    );

    expect(mockT).toHaveBeenCalledWith(ShareI18nKeys.ExpiryNote, { count: 7 });
  });

  it('builds the expiry note in hours when the link expires in under a day', () => {
    mockUseShareLink({
      data: {
        url: 'https://example.com/conversations/share/path-1',
        expiresInDays: 1,
        expiresInHours: 1,
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-1"
        onClose={vi.fn()}
      />,
    );

    expect(mockT).toHaveBeenCalledWith(ShareI18nKeys.ExpiryNoteHours, {
      count: 1,
    });
    expect(mockT).not.toHaveBeenCalledWith(
      ShareI18nKeys.ExpiryNote,
      expect.anything(),
    );
  });

  it('renders with canEditAccess false regardless of the conversation', () => {
    mockUseShareLink();

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-2"
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({ canEditAccess: false }),
      undefined,
    );
  });

  it('shows the loading state while the link is being created', () => {
    mockUseShareLink({ isLoading: true });

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-3"
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({ isLoading: true, url: undefined }),
      undefined,
    );
  });

  it('shows the error state when link creation fails', () => {
    const error = new Error('failed');
    mockUseShareLink({ error });

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-4"
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({ error }),
      undefined,
    );
  });

  it('passes onClose through to SharePopover', () => {
    mockUseShareLink();
    const onClose = vi.fn();

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-5"
        onClose={onClose}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({ onClose }),
      undefined,
    );
  });

  it('passes translated QR copy and download labels to SharePopover', () => {
    mockUseShareLink();

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-6"
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: expect.objectContaining({
          qrCopyButtonLabel: ButtonsI18nKeys.Copy,
          qrCopiedButtonLabel: ShareI18nKeys.CopiedButtonLabel,
          qrDownloadButtonLabel: ButtonsI18nKeys.Download,
          qrDownloadFileName: ShareI18nKeys.QrDownloadFileName,
        }),
      }),
      undefined,
    );
  });
});
