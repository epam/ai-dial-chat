import { ShareDependencyErrorCode } from '@epam/ai-dial-chat-api-client';
import * as chatHooksModuleSharing from '@epam/ai-dial-chat-hooks/sharing';
import { PublishDependencyType } from '@epam/ai-dial-publish-panel';
import { ShareLinkAccess, type SharePopoverProps } from '@epam/ai-dial-share';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advanceSkeletonTime,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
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
      { resolveDependencyIconUrl: mockResolveIcon, includeDependencies: true },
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

  it('passes the accessible name of the dependency scroll region to SharePopover', () => {
    mockUseShareLink();

    render(
      <ShareConversationPopoverContainer
        conversationPath="path-1"
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: expect.objectContaining({
          dependenciesRegionLabel: ShareI18nKeys.DependenciesRegionLabel,
        }),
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

    describe('the option to leave the agents out', () => {
      const withToolset = {
        isComplete: true,
        hasUnexpandedApplications: false,
        shared: [toolset],
        notShared: [],
      };
      const filesOnly = {
        isComplete: true,
        hasUnexpandedApplications: false,
        shared: [
          {
            id: 'files/b/report.pdf',
            name: 'report.pdf',
            type: PublishDependencyType.File,
            location: '',
          },
        ],
        notShared: [],
      };
      const renderContainer = (path = 'path-20') =>
        render(
          <ShareConversationPopoverContainer
            conversationPath={path}
            onClose={vi.fn()}
          />,
        );
      const lastOptions = () =>
        vi.mocked(chatHooksModuleSharing.useShareLink).mock.calls.at(-1)?.[3];

      describe('the loading skeleton of a change of the checkbox', () => {
        const withFileOnly = filesOnly;
        const renderToggling = () => {
          vi.useFakeTimers();
          mockUseShareLink({ dependencies: withToolset });
          const view = renderContainer();
          fireEvent.click(screen.getByRole('checkbox'));
          mockUseShareLink({ isLoading: true, dependencies: withToolset });
          view.rerender(
            <ShareConversationPopoverContainer
              conversationPath="path-20"
              onClose={vi.fn()}
            />,
          );
          return view;
        };
        const settleToFiles = ({
          rerender,
        }: ReturnType<typeof renderToggling>) => {
          mockUseShareLink({ dependencies: withFileOnly });
          rerender(
            <ShareConversationPopoverContainer
              conversationPath="path-20"
              onClose={vi.fn()}
            />,
          );
        };

        it('replaces the old lists with the skeleton, announces it once, and shows the new lists after the minimum time', () => {
          vi.useFakeTimers();
          expectDrawnSkeletonLifecycle({
            renderLoading: renderToggling,
            settle: settleToFiles,
            loadingLabel: ShareI18nKeys.DependenciesLoading,
            querySettled: () => screen.queryByText('report.pdf'),
          });

          expect(screen.queryByText('Search')).toBeNull();
        });

        it('announces the loading text once, in the list status region that was mounted before', () => {
          renderToggling();
          advanceSkeletonTime(10_000);

          expect(
            getStatusRegions().filter(
              (region) =>
                region.textContent === ShareI18nKeys.DependenciesLoading,
            ),
          ).toHaveLength(1);
        });

        it('hides the old lists even before the skeleton is drawn', () => {
          renderToggling();

          expect(screen.queryByText('Search')).toBeNull();
        });

        it('draws no skeleton for an answer that arrives within the show delay', () => {
          vi.useFakeTimers();
          expectFastLoadWithoutSkeleton({
            renderLoading: renderToggling,
            settle: settleToFiles,
            loadingLabel: ShareI18nKeys.DependenciesLoading,
            querySettled: () => screen.queryByText('report.pdf'),
          });
        });

        it('keeps the checkbox mounted, enabled and offered while the skeleton shows', () => {
          renderToggling();
          advanceSkeletonTime(10_000);

          const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
          expect(checkbox.disabled).toBe(false);
          expect(checkbox.checked).toBe(false);
          expect(queryBusyRegion()).toBeTruthy();
        });

        it('keeps the checkbox offered after the answer without agents, though the lists it came from are hidden meanwhile', () => {
          const view = renderToggling();
          settleToFiles(view);
          advanceSkeletonTime(10_000);

          expect(screen.getByRole('checkbox')).toBeTruthy();
          expect(screen.queryByText('Search')).toBeNull();
        });

        it('leaves no skeleton behind when the request fails, and shows the error path as the hook reports it', () => {
          const view = renderToggling();
          advanceSkeletonTime(10_000);
          expect(queryBusyRegion()).toBeTruthy();

          mockUseShareLink({
            error: new Error('network down'),
            dependencies: undefined,
          });
          view.rerender(
            <ShareConversationPopoverContainer
              conversationPath="path-20"
              onClose={vi.fn()}
            />,
          );
          advanceSkeletonTime(10_000);

          expect(queryBusyRegion()).toBeNull();
          expect(screen.queryByText('Search')).toBeNull();
          expect(screen.getByRole('checkbox')).toBeTruthy();
        });

        it('shows the lists of a later answer after a failed request, without a skeleton', () => {
          const view = renderToggling();
          mockUseShareLink({
            error: new Error('network down'),
            dependencies: undefined,
          });
          view.rerender(
            <ShareConversationPopoverContainer
              conversationPath="path-20"
              onClose={vi.fn()}
            />,
          );
          mockUseShareLink({ dependencies: withToolset });
          view.rerender(
            <ShareConversationPopoverContainer
              conversationPath="path-20"
              onClose={vi.fn()}
            />,
          );
          advanceSkeletonTime(10_000);

          expect(queryBusyRegion()).toBeNull();
          expect(screen.getByText('Search')).toBeTruthy();
        });

        it('draws no skeleton for a loading state the checkbox did not start', () => {
          vi.useFakeTimers();
          mockUseShareLink({ dependencies: withToolset });
          const view = renderContainer();
          mockUseShareLink({ isLoading: true, dependencies: withToolset });
          view.rerender(
            <ShareConversationPopoverContainer
              conversationPath="path-20"
              onClose={vi.fn()}
            />,
          );
          advanceSkeletonTime(10_000);

          expect(queryBusyRegion()).toBeNull();
          expect(screen.getByText('Search')).toBeTruthy();
        });
      });

      it('shows no checkbox before the first answer or for an answer with files only', () => {
        mockUseShareLink({ isLoading: true });
        const { rerender } = renderContainer();
        expect(screen.queryByRole('checkbox')).toBeNull();

        mockUseShareLink({ dependencies: filesOnly });
        rerender(
          <ShareConversationPopoverContainer
            conversationPath="path-20"
            onClose={vi.fn()}
          />,
        );
        expect(screen.queryByRole('checkbox')).toBeNull();
      });

      it('shows a checked checkbox with a name and a description once the answer lists a toolset', () => {
        mockUseShareLink({ dependencies: withToolset });

        renderContainer();

        const checkbox = screen.getByRole('checkbox', {
          name: ShareI18nKeys.IncludeDependenciesLabel,
        });
        expect((checkbox as HTMLInputElement).checked).toBe(true);
        expect(checkbox.getAttribute('aria-describedby')).toBeTruthy();
        expect(
          screen.getByText(ShareI18nKeys.IncludeDependenciesHint),
        ).toBeTruthy();
        expect(lastOptions()).toEqual({
          resolveDependencyIconUrl: mockResolveIcon,
          includeDependencies: true,
        });
      });

      it.each([
        ['an application', PublishDependencyType.Application],
        ['a skill', PublishDependencyType.Skill],
      ])('is offered for %s too', (_name, type) => {
        mockUseShareLink({
          dependencies: {
            ...withToolset,
            shared: [{ id: 'x/b/y', name: 'y', type, location: '' }],
          },
        });

        renderContainer();

        expect(screen.getByRole('checkbox')).toBeTruthy();
      });

      it('toggles with the keyboard and asks the hook for a link without the dependencies', async () => {
        const user = userEvent.setup();
        mockUseShareLink({ dependencies: withToolset });
        renderContainer();

        await user.tab();
        await user.keyboard(' ');

        expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(
          false,
        );
        expect(lastOptions()).toEqual({
          resolveDependencyIconUrl: mockResolveIcon,
          includeDependencies: false,
        });
      });

      it('stays shown and unchecked when the answer without dependencies arrives', async () => {
        const user = userEvent.setup();
        mockUseShareLink({ dependencies: withToolset });
        const { rerender } = renderContainer();
        await user.click(screen.getByRole('checkbox'));

        mockUseShareLink({ dependencies: filesOnly });
        rerender(
          <ShareConversationPopoverContainer
            conversationPath="path-20"
            onClose={vi.fn()}
          />,
        );

        const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
        expect(checkbox.checked).toBe(false);
        await user.click(checkbox);
        expect(lastOptions()).toMatchObject({ includeDependencies: true });
      });

      it('starts again, checked and hidden, for another conversation', async () => {
        const user = userEvent.setup();
        mockUseShareLink({ dependencies: withToolset });
        const { rerender } = renderContainer('path-20');
        await user.click(screen.getByRole('checkbox'));

        mockUseShareLink({ dependencies: undefined, isLoading: true });
        rerender(
          <ShareConversationPopoverContainer
            conversationPath="path-21"
            onClose={vi.fn()}
          />,
        );

        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(lastOptions()).toMatchObject({ includeDependencies: true });
      });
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

    it('keeps the generic error text even when a typed dependency error comes with the failure, because a conversation leaves a broken application out instead of failing', () => {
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

      expect(getLastProps().labels?.errorTitle).toBe(ShareI18nKeys.ErrorTitle);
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
