import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CATALOG_CLASS } from '../../../../constants/public-class-names';
import { Header } from '../Header';
import {
  makeItem,
  makeSharedItem,
  openManage,
  openManageIfPresent,
} from './header-fixtures';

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

describe('Header', () => {
  it('marks the Manage trigger with its public class', () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Agent), isEditable: true }}
        onEdit={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Manage' }).classList).toContain(
      CATALOG_CLASS.detailsManageTrigger,
    );
  });

  it('does not render the Manage button when onEdit is not supplied and no other action applies', () => {
    render(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Agent),
          isEditable: true,
          isMyApp: false,
        }}
        isPublishVisible={() => false}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('does not render Edit in the Manage menu when the item is not editable', async () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Agent), isEditable: false }}
        onEdit={vi.fn()}
      />,
    );
    await openManage();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('renders Edit in the Manage menu when onEdit is supplied and the item is editable', async () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Agent), isEditable: true }}
        onEdit={vi.fn()}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('uses editActionLabel for the Edit item label', async () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Agent), isEditable: true }}
        onEdit={vi.fn()}
        texts={{ editActionLabel: 'Modify' }}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Modify' })).toBeTruthy();
  });

  it('calls onEdit with the item when Edit is clicked in the Manage menu', async () => {
    const onEdit = vi.fn();
    const item = {
      ...makeItem(CatalogEntityType.Agent),
      isEditable: true,
    };
    render(<Header item={item} onEdit={onEdit} />);
    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledWith(item);
  });

  it('renders Download in the Manage menu when onDownload is supplied', async () => {
    render(
      <Header item={makeItem(CatalogEntityType.Prompt)} onDownload={vi.fn()} />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('does not render Download when onDownload is absent', async () => {
    render(<Header item={makeItem(CatalogEntityType.Prompt)} />);
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  });

  it('does not render Download when isDownloadVisible returns false', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onDownload={vi.fn()}
        isDownloadVisible={() => false}
      />,
    );
    await openManage();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  });

  it('passes texts.downloadActionLabel through to the Download item label', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Prompt)}
        onDownload={vi.fn()}
        texts={{ downloadActionLabel: 'Export' }}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Export' })).toBeTruthy();
  });

  it('calls onDownload with the item when Download is clicked', async () => {
    const onDownload = vi.fn();
    const item = makeItem(CatalogEntityType.Prompt);
    render(<Header item={item} onDownload={onDownload} />);
    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(onDownload).toHaveBeenCalledWith(item);
  });

  it('renders Delete in the Manage menu', async () => {
    render(<Header item={makeItem(CatalogEntityType.Toolset)} />);
    await openManage();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('does not render Delete in the Manage menu for an item the user does not own', async () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Toolset), isMyApp: false }}
      />,
    );
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('passes texts.deleteActionLabel through to the Delete item label', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        texts={{ deleteActionLabel: 'Remove' }}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('calls onDelete with the item when Delete is clicked in the Manage menu', async () => {
    const onDelete = vi.fn();
    const item = makeItem(CatalogEntityType.Toolset);
    render(<Header item={item} onDelete={onDelete} />);
    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith(item);
  });

  /*
   * The details panel owns the delete confirmation step, so the menu entry
   * only requests it — it never performs the delete or shows progress here.
   */
  it('leaves Delete enabled after it is clicked, since the panel takes over', async () => {
    render(
      <Header item={makeItem(CatalogEntityType.Toolset)} onDelete={vi.fn()} />,
    );
    await openManage();
    const deleteItem = screen.getByRole('button', { name: 'Delete' });
    await userEvent.click(deleteItem);
    expect(deleteItem.hasAttribute('disabled')).toBe(false);
  });

  it('renders Remove from My List in the Manage menu for an item shared with the user', async () => {
    render(<Header item={makeSharedItem()} onUnshare={vi.fn()} />);
    await openManage();
    expect(
      screen.getByRole('button', { name: 'Remove from My List' }),
    ).toBeTruthy();
  });

  it('does not render Remove from My List when isUnshareVisible returns false', async () => {
    render(
      <Header
        item={makeSharedItem()}
        onUnshare={vi.fn()}
        isUnshareVisible={() => false}
      />,
    );
    await openManageIfPresent();
    expect(
      screen.queryByRole('button', { name: 'Remove from My List' }),
    ).toBeNull();
  });

  it('still renders Remove from My List when isUnshareVisible returns true', async () => {
    render(
      <Header
        item={makeSharedItem()}
        onUnshare={vi.fn()}
        isUnshareVisible={() => true}
      />,
    );
    await openManage();
    expect(
      screen.getByRole('button', { name: 'Remove from My List' }),
    ).toBeTruthy();
  });

  it('does not render Remove from My List for an item the user owns', async () => {
    render(
      <Header item={makeItem(CatalogEntityType.Toolset)} onUnshare={vi.fn()} />,
    );
    await openManage();
    expect(
      screen.queryByRole('button', { name: 'Remove from My List' }),
    ).toBeNull();
  });

  it('does not render Remove from My List when onUnshare is not supplied', async () => {
    render(<Header item={makeSharedItem()} isPublishVisible={() => true} />);
    await openManageIfPresent();
    expect(
      screen.queryByRole('button', { name: 'Remove from My List' }),
    ).toBeNull();
  });

  it('passes texts.unshareLabel through to the Remove from My List item label', async () => {
    render(
      <Header
        item={makeSharedItem()}
        onUnshare={vi.fn()}
        texts={{ unshareLabel: 'Stop sharing' }}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeTruthy();
  });

  it('calls onUnshare with the item when Remove from My List is clicked', async () => {
    const onUnshare = vi.fn();
    const item = makeSharedItem();
    render(<Header item={item} onUnshare={onUnshare} />);
    await openManage();
    await userEvent.click(
      screen.getByRole('button', { name: 'Remove from My List' }),
    );
    expect(onUnshare).toHaveBeenCalledWith(item);
  });

  it('renders Remove from My List for a shared Application item', async () => {
    render(
      <Header
        item={makeSharedItem(CatalogEntityType.Agent)}
        onUnshare={vi.fn()}
      />,
    );
    await openManage();
    expect(
      screen.getByRole('button', { name: 'Remove from My List' }),
    ).toBeTruthy();
  });

  it('draws the Manage trigger icon at the large icon size', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
      />,
    );

    expect(screen.getByText('dots icon 24')).toBeTruthy();
  });

  it('uses manageActionLabel for the Manage button accessible name', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        texts={{ manageActionLabel: 'More actions' }}
      />,
    );
    expect(screen.getByRole('button', { name: 'More actions' })).toBeTruthy();
  });
});
