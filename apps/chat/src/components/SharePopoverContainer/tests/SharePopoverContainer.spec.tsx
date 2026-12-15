import * as chatHooksModuleCatalog from '@epam/ai-dial-chat-hooks/catalog';
import * as chatHooksModuleSharing from '@epam/ai-dial-chat-hooks/sharing';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { ShareLinkAccess, type SharePopoverProps } from '@epam/ai-dial-share';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ButtonsI18nKeys,
  ShareI18nKeys,
} from '../../../constants/translation-keys';
import { shareApi } from '../../../server-api/api-client';
import SharePopoverContainer from '../SharePopoverContainer';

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
    );
  });

  it('omits the nested-items note by default', () => {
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
      expect.objectContaining({
        labels: expect.objectContaining({ nestedItemsNote: undefined }),
      }),
      undefined,
    );
  });

  it('passes the nested-items note when isQuickApp is true', () => {
    mockUseShareLink();
    render(
      <SharePopoverContainer
        itemId="item-1"
        canEditAccess={chatHooksModuleCatalog.canEditShareAccess(
          CatalogEntityType.Agent,
        )}
        isQuickApp
        onClose={vi.fn()}
      />,
    );

    expect(mockSharePopover).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: expect.objectContaining({
          nestedItemsNote: ShareI18nKeys.NestedItemsNote,
        }),
      }),
      undefined,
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
});
