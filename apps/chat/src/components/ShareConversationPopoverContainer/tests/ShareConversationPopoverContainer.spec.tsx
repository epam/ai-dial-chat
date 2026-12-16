import { ShareDependencyErrorCode } from '@epam/ai-dial-chat-api-client';
import * as chatHooksModuleSharing from '@epam/ai-dial-chat-hooks/sharing';
import { PublishDependencyType } from '@epam/ai-dial-publish-panel';
import { ShareLinkAccess, type SharePopoverProps } from '@epam/ai-dial-share';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceSkeletonTime,
  getStatusRegions,
  queryBusyRegion,
} from '../../../../../../tools/testing/skeleton.mjs';
import {
  ButtonsI18nKeys,
  PublishI18nKeys,
  ShareI18nKeys,
} from '../../../constants/translation-keys';
import { shareApi } from '../../../server-api/api-client';
import ShareConversationPopoverContainer from '../ShareConversationPopoverContainer';

const { mockSharePopover, mockT, mockResolveIcon } = vi.hoisted(() => ({
  mockSharePopover: vi.fn(
    (props: SharePopoverProps) => props.dependenciesSlot ?? null,
  ),
  mockT: vi.fn((key: string, _options?: Record<string, unknown>) => key),
  mockResolveIcon: vi.fn(),
}));

vi.mock('../../../hooks/publish/usePublishDependencyIconResolver', () => ({
  usePublishDependencyIconResolver: () => mockResolveIcon,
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
      undefined,
      { resolveDependencyIconUrl: mockResolveIcon },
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

  describe('dependency block', () => {
    const toolset = {
      id: 'toolsets/b/Search__1.0.0',
      name: 'Search',
      type: PublishDependencyType.Toolset,
      location: '',
    };
    const skill = {
      id: 'skills/other/Docs',
      name: 'Docs',
      type: PublishDependencyType.Skill,
      location: '',
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    const getLastProps = (): SharePopoverProps => {
      const calls = mockSharePopover.mock.calls;
      return calls[calls.length - 1][0];
    };

    it('lists what the conversation link grants and what it leaves out, worded for a conversation', () => {
      mockUseShareLink({
        dependencies: {
          isComplete: true,
          hasUnexpandedApplications: false,
          shared: [toolset],
          notShared: [skill],
        },
      });

      render(
        <ShareConversationPopoverContainer
          conversationPath="path-7"
          onClose={vi.fn()}
        />,
      );

      expect(
        screen.getByRole('region', {
          name: ShareI18nKeys.DependenciesIncludedTitle,
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('region', {
          name: ShareI18nKeys.DependenciesNotSharedTitle,
        }),
      ).toBeTruthy();
      expect(mockT).toHaveBeenCalledWith(
        ShareI18nKeys.DependenciesIncludedDescription,
        expect.objectContaining({
          entity: PublishI18nKeys.DependenciesEntityConversation,
        }),
      );
    });

    it('never describes edit access, because a conversation link is view-only', () => {
      mockUseShareLink({
        dependencies: {
          isComplete: true,
          hasUnexpandedApplications: false,
          shared: [toolset],
          notShared: [],
        },
      });

      render(
        <ShareConversationPopoverContainer
          conversationPath="path-7"
          onClose={vi.fn()}
        />,
      );

      expect(
        screen.queryByText(ShareI18nKeys.DependenciesIncludedDescriptionEdit),
      ).toBeNull();
    });

    it('draws one dependency skeleton while the first link is created', () => {
      vi.useFakeTimers();
      mockUseShareLink({ isLoading: true });

      render(
        <ShareConversationPopoverContainer
          conversationPath="path-8"
          onClose={vi.fn()}
        />,
      );
      act(() => {
        advanceSkeletonTime(10_000);
      });

      expect(queryBusyRegion()).toBeTruthy();
      expect(getStatusRegions().map((region) => region.textContent)).toContain(
        ShareI18nKeys.DependenciesLoading,
      );
    });

    it('shows the named text of a refused dependency application in place of the generic error', () => {
      mockUseShareLink({
        error: new Error('refused'),
        dependencyError: {
          code: ShareDependencyErrorCode.ShareDependencyRejected,
          resourceUrl: 'applications/b/Agent__1.0.0',
        },
      });

      render(
        <ShareConversationPopoverContainer
          conversationPath="path-9"
          onClose={vi.fn()}
        />,
      );

      expect(getLastProps().labels?.errorTitle).toBe(
        ShareI18nKeys.ErrorDependencyRejected,
      );
      expect(mockT).toHaveBeenCalledWith(
        ShareI18nKeys.ErrorDependencyRejected,
        {
          entity: PublishI18nKeys.DependenciesEntityConversation,
          name: 'Agent',
        },
      );
    });

    it('keeps the generic error text for any other failure', () => {
      mockUseShareLink({ error: new Error('network down') });

      render(
        <ShareConversationPopoverContainer
          conversationPath="path-10"
          onClose={vi.fn()}
        />,
      );

      expect(getLastProps().labels?.errorTitle).toBe(ShareI18nKeys.ErrorTitle);
    });

    it('keeps the labels and the slot element stable across a re-render with the same data', () => {
      mockUseShareLink({
        dependencies: {
          isComplete: true,
          hasUnexpandedApplications: false,
          shared: [toolset],
          notShared: [],
        },
      });
      const { rerender } = render(
        <ShareConversationPopoverContainer
          conversationPath="path-11"
          onClose={vi.fn()}
        />,
      );
      const first = getLastProps();

      rerender(
        <ShareConversationPopoverContainer
          conversationPath="path-11"
          onClose={vi.fn()}
        />,
      );
      const second = getLastProps();

      expect(second.labels).toBe(first.labels);
      expect(second.dependenciesSlot).toBe(first.dependenciesSlot);
    });
  });
});
