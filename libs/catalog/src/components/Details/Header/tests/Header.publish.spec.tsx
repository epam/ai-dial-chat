import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Header } from '../Header';
import { makeItem, openManage, openManageIfPresent } from './header-fixtures';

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
  it('does not render Publish for a Prompt item by default', async () => {
    render(<Header item={makeItem(CatalogEntityType.Prompt)} />);
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('does not render the Manage button for a Model item the user cannot edit, publish, or delete', () => {
    render(
      <Header
        item={{ ...makeItem(CatalogEntityType.Model), isMyApp: false }}
        isPublishVisible={() => false}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('renders Publish inside the Manage menu for a Model item', async () => {
    render(<Header item={makeItem(CatalogEntityType.Model)} />);
    await openManage();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
  });

  it('renders Publish inside the Manage menu for a Toolset item by default', async () => {
    render(<Header item={makeItem(CatalogEntityType.Toolset)} />);
    await openManage();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
  });

  it('uses the publish visibility predicate', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        isPublishVisible={() => false}
      />,
    );
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('calls onOpenPublish when Publish is clicked in the Manage menu', async () => {
    const onOpenPublish = vi.fn();
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onOpenPublish={onOpenPublish}
      />,
    );
    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(onOpenPublish).toHaveBeenCalledOnce();
  });

  it('renders Unpublish instead of Publish once the item has a published folder', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onOpenUnpublish={vi.fn()}
        hasPublishedFolders
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Unpublish' })).toBeTruthy();
    /* The two are mutually exclusive: the menu shows the item's current state. */
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
  });

  it('renders Publish while the item has no published folder', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onOpenUnpublish={vi.fn()}
        hasPublishedFolders={false}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
  });

  it('keeps Publish when the unpublish predicate rejects the item', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onOpenUnpublish={vi.fn()}
        isUnpublishVisible={() => false}
        hasPublishedFolders
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
  });

  /*
   * [#9500](https://github.com/epam/ai-dial-chat/issues/9500): a published
   * copy's history is resolved up front by the panel, so the Manage slot waits
   * for it rather than showing a speculative trigger that vanishes once the
   * lookup says the caller may not unpublish.
   */
  describe('Manage slot while the unpublish lookup is outstanding', () => {
    const renderPublishedCopy = (
      props?: Partial<ComponentProps<typeof Header>>,
    ) =>
      render(
        <Header
          item={{ ...makeItem(CatalogEntityType.Agent), isMyApp: false }}
          isPublishVisible={() => false}
          isUnpublishVisible={() => true}
          onOpenUnpublish={vi.fn()}
          isPublishHistoryResolved={false}
          {...props}
        />,
      );

    it('renders no trigger for an item the host says is unpublishable', () => {
      renderPublishedCopy();
      expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    });

    it('withholds the other Manage entries too until the lookup settles', () => {
      renderPublishedCopy({ onDownload: vi.fn() });

      expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    });

    it('shows the remaining entry once the lookup settles with no folder', () => {
      renderPublishedCopy({
        onDownload: vi.fn(),
        isPublishHistoryResolved: true,
        hasPublishedFolders: false,
      });

      expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
    });

    it('shows Unpublish once the lookup resolves to a folder', () => {
      renderPublishedCopy({
        isPublishHistoryResolved: true,
        hasPublishedFolders: true,
      });

      /* The copy's only action, so it lands in the row rather than a menu of one. */
      expect(screen.getByRole('button', { name: 'Unpublish' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    });

    it('drops the trigger again when the lookup resolves to no folder', () => {
      renderPublishedCopy({
        isPublishHistoryResolved: true,
        hasPublishedFolders: false,
      });

      expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    });

    it('leaves the trigger hidden for a host that supplies no unpublish rule', () => {
      renderPublishedCopy({ isUnpublishVisible: undefined });

      expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    });

    it('leaves the trigger hidden when the host rejects the item', () => {
      renderPublishedCopy({ isUnpublishVisible: () => false });

      expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    });
  });

  it('shows neither entry when the publish predicate rejects an item with no published folder', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onEdit={vi.fn()}
        onOpenUnpublish={vi.fn()}
        isPublishVisible={() => false}
      />,
    );
    await openManage();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unpublish' })).toBeNull();
  });

  it('calls onOpenUnpublish when Unpublish is clicked in the Manage menu', async () => {
    const onOpenUnpublish = vi.fn();
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onOpenUnpublish={onOpenUnpublish}
        hasPublishedFolders
      />,
    );
    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));
    expect(onOpenUnpublish).toHaveBeenCalledOnce();
  });

  it('uses texts.unpublishLabel for the Unpublish entry', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        onOpenUnpublish={vi.fn()}
        hasPublishedFolders
        texts={{ unpublishLabel: 'Remove from Organization' }}
      />,
    );
    await openManage();
    expect(
      screen.getByRole('button', { name: 'Remove from Organization' }),
    ).toBeTruthy();
  });
});
