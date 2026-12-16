import { ShareDependencyErrorCode } from '@epam/ai-dial-chat-api-client';
import * as chatHooksModuleCatalog from '@epam/ai-dial-chat-hooks/catalog';
import * as chatHooksModuleSharing from '@epam/ai-dial-chat-hooks/sharing';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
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
import SharePopoverContainer from '../SharePopoverContainer';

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

describe('SharePopoverContainer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls useShareLink with the item id and wires the result to SharePopover', () => {
    mockUseShareLink({
      data: {
        url: 'https://example.com/marketplace/share/item-1',
        expiresInDays: 3,
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Agent,
        )}
        onClose={vi.fn()}
      />,
    );

    expect(chatHooksModuleSharing.useShareLink).toHaveBeenCalledWith(
      shareApi,
      'item-1',
      undefined,
      { resolveDependencyIconUrl: mockResolveIcon },
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com/marketplace/share/item-1',
        isLoading: false,
        error: null,
        access: [ShareLinkAccess.View],
        labels: expect.objectContaining({
          expiryNote: ShareI18nKeys.ExpiryNote,
        }),
      }),
      undefined,
    );
  });

  it('passes no expiry note when the share link has no expiresInDays', () => {
    mockUseShareLink({
      data: {
        url: 'https://example.com/marketplace/share/item-1',
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Agent,
        )}
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com/marketplace/share/item-1',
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
        url: 'https://example.com/marketplace/share/item-1',
        expiresInDays: 7,
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Agent,
        )}
        onClose={vi.fn()}
      />,
    );

    expect(mockT).toHaveBeenCalledWith(ShareI18nKeys.ExpiryNote, { count: 7 });
  });

  it('builds the expiry note in hours when the link expires in under a day', () => {
    mockUseShareLink({
      data: {
        url: 'https://example.com/marketplace/share/item-1',
        expiresInDays: 1,
        expiresInHours: 1,
        access: [ShareLinkAccess.View],
      },
    });

    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Agent,
        )}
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

  it('passes canEditAccess true for an Application item', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Agent,
        )}
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({ canEditAccess: true }),
      undefined,
    );
  });

  it('passes canEditAccess false for a Model item', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Model,
        )}
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({ canEditAccess: false }),
      undefined,
    );
  });

  it('calls useShareLink with the item id for a prompt, same as any other type', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Prompt,
        )}
        onClose={vi.fn()}
      />,
    );

    expect(chatHooksModuleSharing.useShareLink).toHaveBeenCalledWith(
      shareApi,
      'item-1',
      undefined,
      { resolveDependencyIconUrl: mockResolveIcon },
    );
  });

  it('passes canEditAccess true for a prompt', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Prompt,
        )}
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({ canEditAccess: true }),
      undefined,
    );
  });

  it('passes translated QR copy and download labels to SharePopover', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Model,
        )}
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

  it('passes the default deployment-worded visibility notes', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer itemId="item-1" canEditAccess onClose={vi.fn()} />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: expect.objectContaining({
          visibilityNote: ShareI18nKeys.VisibilityNote,
          visibilityNoteEdit: ShareI18nKeys.VisibilityNoteEdit,
        }),
      }),
      undefined,
    );
  });

  it('passes the visibility notes the host supplies instead of the defaults', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer
        itemId="projects/a1b2c3/q4"
        canEditAccess
        visibilityNote="Project view note"
        visibilityNoteEdit="Project edit note"
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: expect.objectContaining({
          visibilityNote: 'Project view note',
          visibilityNoteEdit: 'Project edit note',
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
    const dependencies = {
      isComplete: true,
      hasUnexpandedApplications: false,
      shared: [toolset],
      notShared: [],
    };
    const APPLICATION_ID = 'applications/b/Helper__1.0.0';

    afterEach(() => {
      vi.useRealTimers();
    });

    const renderContainer = (itemId: string) =>
      render(
        <SharePopoverContainer
          itemId={itemId}
          canEditAccess
          onClose={vi.fn()}
        />,
      );
    const getLastProps = (): SharePopoverProps => {
      const calls = mockSharePopover.mock.calls;
      return calls[calls.length - 1][0];
    };

    it('fills the slot with the sections of an application, worded for an application', () => {
      mockUseShareLink({ dependencies });

      renderContainer(APPLICATION_ID);

      expect(
        screen.getByRole('region', {
          name: ShareI18nKeys.DependenciesIncludedTitle,
        }),
      ).toBeTruthy();
      expect(mockT).toHaveBeenCalledWith(
        ShareI18nKeys.DependenciesIncludedDescription,
        expect.objectContaining({
          entity: PublishI18nKeys.DependenciesEntityApplication,
        }),
      );
    });

    it.each([
      ['a toolset', 'toolsets/b/Search__1.0.0'],
      ['a skill', 'skills/b/Docs'],
      ['a prompt', 'prompts/b/Greeting'],
      ['a project', 'projects/b/Q4'],
      ['a model', 'gpt-4o'],
    ])('leaves the slot empty for %s', (_name, itemId) => {
      mockUseShareLink({ dependencies });

      renderContainer(itemId);

      expect(getLastProps().dependenciesSlot).toBeUndefined();
      expect(screen.queryByRole('region')).toBeNull();
    });

    it('draws no skeleton while a toolset link is created', () => {
      vi.useFakeTimers();
      mockUseShareLink({ isLoading: true });

      renderContainer('toolsets/b/Search__1.0.0');
      act(() => {
        advanceSkeletonTime(10_000);
      });

      expect(queryBusyRegion()).toBeNull();
      expect(getStatusRegions()).toHaveLength(0);
    });

    it('draws one dependency skeleton while the first link of an application is created', () => {
      vi.useFakeTimers();
      mockUseShareLink({ isLoading: true });

      renderContainer(APPLICATION_ID);
      act(() => {
        advanceSkeletonTime(10_000);
      });

      expect(queryBusyRegion()).toBeTruthy();
      expect(getStatusRegions().map((region) => region.textContent)).toContain(
        ShareI18nKeys.DependenciesLoading,
      );
    });

    it('follows the access level the sharer selects before the new link arrives', () => {
      mockUseShareLink({ dependencies });
      renderContainer(APPLICATION_ID);
      expect(
        screen.getByText(ShareI18nKeys.DependenciesIncludedDescription),
      ).toBeTruthy();
      act(() => {
        getLastProps().onAccessChange([
          ShareLinkAccess.View,
          ShareLinkAccess.Edit,
        ]);
      });

      expect(
        screen.getByText(ShareI18nKeys.DependenciesIncludedDescriptionEdit),
      ).toBeTruthy();
    });

    it('describes the access of the link that is still in place once a request has failed, not the one the sharer picked', () => {
      mockUseShareLink({
        data: {
          url: 'https://example.com/catalog/shared/abc',
          access: [ShareLinkAccess.View],
        },
        dependencies,
      });
      const { rerender } = renderContainer(APPLICATION_ID);
      act(() => {
        getLastProps().onAccessChange([
          ShareLinkAccess.View,
          ShareLinkAccess.Edit,
        ]);
      });
      expect(
        screen.getByText(ShareI18nKeys.DependenciesIncludedDescriptionEdit),
      ).toBeTruthy();

      mockUseShareLink({
        data: {
          url: 'https://example.com/catalog/shared/abc',
          access: [ShareLinkAccess.View],
        },
        dependencies,
        error: new Error('network down'),
      });
      rerender(
        <SharePopoverContainer
          itemId={APPLICATION_ID}
          canEditAccess
          onClose={vi.fn()}
        />,
      );

      expect(
        screen.getByText(ShareI18nKeys.DependenciesIncludedDescription),
      ).toBeTruthy();
      expect(
        screen.queryByText(ShareI18nKeys.DependenciesIncludedDescriptionEdit),
      ).toBeNull();
    });

    it('sends the selected access to the share-link request', () => {
      const setAccess = vi.fn();
      mockUseShareLink({ dependencies, setAccess });
      renderContainer(APPLICATION_ID);
      const edit = [ShareLinkAccess.View, ShareLinkAccess.Edit];

      act(() => {
        getLastProps().onAccessChange(edit);
      });

      expect(setAccess).toHaveBeenCalledWith(edit);
    });

    it('shows the named text of a missing dependency application in place of the generic error', () => {
      mockUseShareLink({
        error: new Error('refused'),
        dependencyError: {
          code: ShareDependencyErrorCode.ShareDependencyNotFound,
          resourceUrl: 'applications/b/Agent__1.0.0',
        },
      });

      renderContainer(APPLICATION_ID);

      expect(getLastProps().labels?.errorTitle).toBe(
        ShareI18nKeys.ErrorDependencyNotFound,
      );
      expect(mockT).toHaveBeenCalledWith(
        ShareI18nKeys.ErrorDependencyNotFound,
        {
          entity: PublishI18nKeys.DependenciesEntityApplication,
          name: 'Agent',
        },
      );
    });

    it('shows the file refusal text when DIAL Core refuses the shared application over a file', () => {
      mockUseShareLink({
        error: new Error('refused'),
        dependencyError: {
          code: ShareDependencyErrorCode.ShareApplicationFileRejected,
          resourceUrl: APPLICATION_ID,
        },
      });

      renderContainer(APPLICATION_ID);

      expect(getLastProps().labels?.errorTitle).toBe(
        ShareI18nKeys.ErrorApplicationFileRejected,
      );
      expect(mockT).toHaveBeenCalledWith(
        ShareI18nKeys.ErrorApplicationFileRejected,
        { entity: PublishI18nKeys.DependenciesEntityApplication },
      );
    });

    it('keeps the generic error text for any other failure', () => {
      mockUseShareLink({ error: new Error('network down') });

      renderContainer(APPLICATION_ID);

      expect(getLastProps().labels?.errorTitle).toBe(ShareI18nKeys.ErrorTitle);
    });

    it('keeps the labels and the slot element stable across a re-render with the same data', () => {
      mockUseShareLink({ dependencies });
      const { rerender } = render(
        <SharePopoverContainer
          itemId={APPLICATION_ID}
          canEditAccess
          onClose={vi.fn()}
        />,
      );
      const first = getLastProps();

      rerender(
        <SharePopoverContainer
          itemId={APPLICATION_ID}
          canEditAccess
          onClose={vi.fn()}
        />,
      );
      const second = getLastProps();

      expect(second.labels).toBe(first.labels);
      expect(second.dependenciesSlot).toBe(first.dependenciesSlot);
    });
  });
});
