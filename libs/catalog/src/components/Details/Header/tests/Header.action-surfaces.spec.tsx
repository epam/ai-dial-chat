import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../../models/catalog-item';
import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../../types/toolset-auth';
import { Header } from '../Header';
import { makeItem, openManage } from './header-fixtures';

vi.mock('@epam/ai-dial-ui-kit', async () =>
  (await import('./header-mocks')).mockUiKit(),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./header-mocks')).mockTablerIcons(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./header-mocks')).mockChatShared(importOriginal),
);
vi.mock('../ShareButton/ShareButton', async () =>
  (await import('./header-mocks')).mockShareButton(),
);
vi.mock('../HeaderCopyLinkButton', async () =>
  (await import('./header-mocks')).mockHeaderCopyLinkButton(),
);
vi.mock('../CredentialsApiKeyOverlay/CredentialsApiKeyOverlay', async () =>
  (await import('./header-mocks')).mockCredentialsApiKeyOverlay(),
);

/*
 * Which of Share and Publish sits in the action row and which sits in the
 * Manage menu is host-configurable. The defaults are the historical
 * arrangement (covered in `Header.publish.spec.tsx`); these cover the
 * opt-in swap.
 */
describe('Header action-surface arrangement', () => {
  it('keeps Share in the action row and Publish in the Manage menu by default', async () => {
    render(<Header item={makeItem(CatalogEntityType.Model)} />);
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    await openManage();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
  });

  it('moves Share into the Manage menu when isSharePrimary returns false', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        isSharePrimary={() => false}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    await openManage();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('calls onShare with the item when the Manage-menu Share entry is clicked', async () => {
    const onShare = vi.fn();
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        isSharePrimary={() => false}
        onShare={onShare}
      />,
    );
    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(onShare).toHaveBeenCalledWith(makeItem(CatalogEntityType.Model));
  });

  it('opens the share overlay from the Manage trigger instead of calling onShare', async () => {
    const onShare = vi.fn();
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        isSharePrimary={() => false}
        onShare={onShare}
        shareOverlay={() => <div>share overlay content</div>}
      />,
    );
    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByText('share overlay content')).toBeTruthy();
    expect(onShare).not.toHaveBeenCalled();
  });

  it('does not offer Share in the Manage menu for an item the user does not own', async () => {
    render(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Agent),
          isMyApp: false,
          isEditable: true,
        }}
        isSharePrimary={() => false}
        onEdit={vi.fn()}
      />,
    );
    await openManage();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });

  it('honours isShareVisible for the Manage-menu Share entry', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        isSharePrimary={() => false}
        isShareVisible={() => false}
      />,
    );
    await openManage();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });

  it('promotes Publish to the action row when isPublishPrimary returns true', async () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Model), isEditable: true }}
        isPublishPrimary={() => true}
        onEdit={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
    await openManage();
    /* Promoted to the row means gone from the menu — one surface, never both. */
    expect(screen.getAllByRole('button', { name: 'Publish' })).toHaveLength(1);
  });

  it('promotes Unpublish to the action row once the item has a published folder', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        isPublishPrimary={() => true}
        onOpenUnpublish={vi.fn()}
        hasPublishedFolders
      />,
    );
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('calls onOpenPublish when the promoted Publish button is clicked', async () => {
    const onOpenPublish = vi.fn();
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        isPublishPrimary={() => true}
        onOpenPublish={onOpenPublish}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onOpenPublish).toHaveBeenCalledOnce();
  });

  it('starts the publish-history lookup on hover of the promoted Publish button', async () => {
    const onRequestPublishHistory = vi.fn();
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        isPublishPrimary={() => true}
        onRequestPublishHistory={onRequestPublishHistory}
      />,
    );
    await userEvent.hover(screen.getByRole('button', { name: 'Publish' }));
    expect(onRequestPublishHistory).toHaveBeenCalled();
  });

  it('keeps the publish-history lookup on the Manage trigger when Publish is promoted', async () => {
    const onRequestPublishHistory = vi.fn();
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Model), isEditable: true }}
        isPublishPrimary={() => true}
        isPublishVisible={() => false}
        onEdit={vi.fn()}
        onRequestPublishHistory={onRequestPublishHistory}
      />,
    );
    /*
     * No Publish button to hover, so the Manage trigger has to keep the
     * lookup alive or "Unpublish" could never resolve.
     */
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    await userEvent.hover(screen.getByRole('button', { name: 'Manage' }));
    expect(onRequestPublishHistory).toHaveBeenCalled();
  });

  it('renders Use in chat and Publish in the row with Share and Delete in the menu when both predicates are flipped', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Agent)}
        onDelete={vi.fn()}
        isSharePrimary={() => false}
        isPublishPrimary={() => true}
      />,
    );
    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    await openManage();
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });
});

describe('Header — read-only', () => {
  it('withholds Share, Publish, Edit, and Delete — leaving no Manage menu at all', () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Model), isEditable: true }}
        onShare={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        isPublishPrimary={() => true}
        isReadonly
      />,
    );

    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('withholds Unpublish and "Revoke access" even once their lookups have resolved', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onOpenUnpublish={vi.fn()}
        hasPublishedFolders
        isPublishPrimary={() => true}
        onRevokeShare={vi.fn()}
        isReadonly
      />,
    );

    expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('withholds the credentials Log in button for a signed-out toolset', () => {
    render(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Toolset),
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            userStatus: CredentialStatus.SignedOut,
          },
        }}
        onLogin={vi.fn()}
        isReadonly
      />,
    );

    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
  });

  it('keeps the non-mutating actions — "Use in chat" and Download', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onUseInChat={vi.fn()}
        onDownload={vi.fn()}
        isDownloadPrimary={() => true}
        isReadonly
      />,
    );

    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });
});

describe('Header — the last action standing', () => {
  const makeSharedToolset = (): CatalogItem => ({
    ...makeItem(CatalogEntityType.Toolset),
    isMyApp: false,
    sharedWithMe: true,
  });

  it('renders the only surviving action as a button instead of the overflow menu', () => {
    render(
      <Header
        item={makeSharedToolset()}
        onUnshare={vi.fn()}
        isPublishVisible={() => false}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Remove from My List' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('calls the action when the promoted button is clicked', async () => {
    const onUnshare = vi.fn();
    const item = makeSharedToolset();
    render(
      <Header
        item={item}
        onUnshare={onUnshare}
        isPublishVisible={() => false}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove from My List' }),
    );

    expect(onUnshare).toHaveBeenCalledWith(item);
  });

  it('keeps a destructive action styled as one once promoted', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        isPublishVisible={() => false}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Delete' }).dataset.variant).toBe(
      'danger',
    );
  });

  it('keeps the overflow menu once a second action survives', async () => {
    render(
      <Header
        item={makeSharedToolset()}
        onUnshare={vi.fn()}
        onDownload={vi.fn()}
        isPublishVisible={() => false}
      />,
    );

    expect(
      screen.queryByRole('button', { name: 'Remove from My List' }),
    ).toBeNull();
    await openManage();
    expect(
      screen.getByRole('button', { name: 'Remove from My List' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('holds the overflow menu for an item whose Revoke access entry resolves lazily', () => {
    const onFetchRecipientsCount = vi.fn().mockResolvedValue(0);
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        isPublishVisible={() => false}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={onFetchRecipientsCount}
      />,
    );

    /*
     * Delete is the only entry, but the recipient count is what decides
     * whether a second one joins it, so the trigger stays put.
     */
    expect(screen.getByRole('button', { name: 'Manage' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('holds back the Manage slot for an item whose Unpublish entry is still resolving', () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Agent), isMyApp: false }}
        isPublishVisible={() => true}
        isUnpublishVisible={() => true}
        onOpenUnpublish={vi.fn()}
        isPublishHistoryResolved={false}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('promotes a lone Unpublish once the history for an unpublishable copy has resolved', async () => {
    const onOpenUnpublish = vi.fn();
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Toolset), isMyApp: false }}
        isPublishVisible={() => false}
        isUnpublishVisible={() => true}
        onOpenUnpublish={onOpenUnpublish}
        isPublishHistoryResolved
        hasPublishedFolders
      />,
    );

    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));
    expect(onOpenUnpublish).toHaveBeenCalledOnce();
  });

  it('keeps the menu for a lone Unpublish when the host supplies no unpublish rule', () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Toolset), isMyApp: false }}
        isPublishVisible={() => false}
        onOpenUnpublish={vi.fn()}
        isPublishHistoryResolved
        hasPublishedFolders
      />,
    );

    /*
     * Without a rule nothing resolves the history up front, so the entry
     * could still be settling under a hover and the trigger holds.
     */
    expect(screen.getByRole('button', { name: 'Manage' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
  });

  it('keeps the menu when Unpublish resolves alongside another action', async () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Toolset), isMyApp: false }}
        isPublishVisible={() => false}
        isUnpublishVisible={() => true}
        onOpenUnpublish={vi.fn()}
        onDownload={vi.fn()}
        isPublishHistoryResolved
        hasPublishedFolders
      />,
    );

    await openManage();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('keeps the menu for an entry the count later rules out, rather than swapping surface mid-hover', async () => {
    const onFetchRecipientsCount = vi.fn().mockResolvedValue(0);
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        isPublishVisible={() => false}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={onFetchRecipientsCount}
      />,
    );

    /*
     * Hovering settles the count at zero, so Delete is once again the only
     * entry — and the trigger the pointer is on must not become it.
     */
    await userEvent.hover(screen.getByRole('button', { name: 'Manage' }));
    await waitFor(() => expect(onFetchRecipientsCount).toHaveBeenCalled());

    expect(screen.getByRole('button', { name: 'Manage' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('does not swap the trigger out from under an open menu', async () => {
    const { rerender } = render(
      <Header
        item={makeSharedToolset()}
        onUnshare={vi.fn()}
        onDownload={vi.fn()}
        isPublishVisible={() => false}
      />,
    );

    await openManage();
    /*
     * The host resolves the item's details and Download drops away, leaving
     * a single entry behind — with the menu open, it stays an entry.
     */
    rerender(
      <Header
        item={makeSharedToolset()}
        onUnshare={vi.fn()}
        isPublishVisible={() => false}
      />,
    );

    expect(screen.getByRole('button', { name: 'Manage' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Remove from My List' }),
    ).toBeTruthy();
  });
});
