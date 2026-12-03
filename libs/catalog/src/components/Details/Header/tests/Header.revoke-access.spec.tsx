import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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
  it('renders Revoke access in the Manage menu for an item the user owns', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Revoke access' })).toBeTruthy();
  });

  it('does not render Revoke access for an item shared with the user', async () => {
    render(<Header item={makeSharedItem()} onRevokeShare={vi.fn()} />);
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Revoke access' })).toBeNull();
  });

  it('does not render Revoke access when onRevokeShare is not supplied', async () => {
    render(<Header item={makeItem(CatalogEntityType.Toolset)} />);
    await openManage();
    expect(screen.queryByRole('button', { name: 'Revoke access' })).toBeNull();
  });

  it('does not render Revoke access when isRevokeShareVisible returns false', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Prompt)}
        onRevokeShare={vi.fn()}
        isRevokeShareVisible={() => false}
      />,
    );
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Revoke access' })).toBeNull();
  });

  it('still renders Revoke access when isRevokeShareVisible returns true', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        isRevokeShareVisible={() => true}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Revoke access' })).toBeTruthy();
  });

  /* The predicate narrows the built-in rule; it must not resurrect a hidden action. */
  it('does not render Revoke access for a shared item even when isRevokeShareVisible returns true', async () => {
    render(
      <Header
        item={makeSharedItem()}
        onRevokeShare={vi.fn()}
        isRevokeShareVisible={() => true}
      />,
    );
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Revoke access' })).toBeNull();
  });

  it('passes texts.revokeShareLabel through to the Revoke access item label', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        texts={{ revokeShareLabel: 'Stop sharing with everyone' }}
      />,
    );
    await openManage();
    expect(
      screen.getByRole('button', { name: 'Stop sharing with everyone' }),
    ).toBeTruthy();
  });

  it('calls onRevokeShare with the item when Revoke access is clicked', async () => {
    const onRevokeShare = vi.fn();
    const item = makeItem(CatalogEntityType.Toolset);
    render(<Header item={item} onRevokeShare={onRevokeShare} />);
    await openManage();
    await userEvent.click(
      screen.getByRole('button', { name: 'Revoke access' }),
    );
    expect(onRevokeShare).toHaveBeenCalledWith(item);
  });

  it('hides Revoke access for an owned item nobody currently holds access to', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={vi.fn().mockResolvedValue(0)}
      />,
    );
    await openManage();
    expect(screen.queryByRole('button', { name: 'Revoke access' })).toBeNull();
  });

  it('shows the recipient count in the Revoke access label when it is known', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={vi.fn().mockResolvedValue(3)}
      />,
    );
    await openManage();
    expect(
      await screen.findByRole('button', { name: 'Revoke access (3)' }),
    ).toBeTruthy();
  });

  it('uses texts.revokeShareLabelWithCount to format the counted label', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={vi.fn().mockResolvedValue(2)}
        texts={{
          revokeShareLabelWithCount: (count) => `Отозвать у ${count} человек`,
        }}
      />,
    );
    await openManage();
    expect(
      await screen.findByRole('button', { name: 'Отозвать у 2 человек' }),
    ).toBeTruthy();
  });

  it('keeps Revoke access visible with an uncounted label when the count is unknown', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    await openManage();
    expect(
      await screen.findByRole('button', { name: 'Revoke access' }),
    ).toBeTruthy();
  });

  it('keeps Revoke access reachable when the recipient-count lookup rejects', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={vi.fn().mockRejectedValue(new Error('boom'))}
      />,
    );
    await openManage();
    expect(
      await screen.findByRole('button', { name: 'Revoke access' }),
    ).toBeTruthy();
  });

  it('requests the recipient count when the Manage menu opens, not on render', async () => {
    const onFetchRecipientsCount = vi.fn().mockResolvedValue(1);
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={onFetchRecipientsCount}
      />,
    );

    expect(onFetchRecipientsCount).not.toHaveBeenCalled();

    await openManage();
    expect(onFetchRecipientsCount).toHaveBeenCalledWith(
      makeItem(CatalogEntityType.Toolset),
    );
  });

  /* Hovering starts the lookup early; the subsequent click must not repeat it. */
  it('requests the recipient count once when the Manage button is hovered and then clicked', async () => {
    const onFetchRecipientsCount = vi.fn().mockResolvedValue(1);
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={onFetchRecipientsCount}
      />,
    );

    await userEvent.hover(screen.getByRole('button', { name: 'Manage' }));
    await openManage();

    expect(onFetchRecipientsCount).toHaveBeenCalledOnce();
  });

  it('withholds Revoke access while the recipient count is still loading', async () => {
    /* Never settles, so the entry is observed mid-flight. */
    const pendingLookup = new Promise<number>(() => undefined);
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={vi.fn().mockReturnValue(pendingLookup)}
      />,
    );
    await openManage();
    expect(screen.queryByRole('button', { name: 'Revoke access' })).toBeNull();
  });

  it('re-requests the recipient count for a newly displayed item', async () => {
    const onFetchRecipientsCount = vi.fn().mockResolvedValue(1);
    const { rerender } = render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={onFetchRecipientsCount}
      />,
    );
    await openManage();
    /* Close it again so the next click reopens rather than dismisses. */
    await openManage();

    onFetchRecipientsCount.mockResolvedValue(5);
    rerender(
      <Header
        item={{ ...makeItem(CatalogEntityType.Toolset), id: '2' }}
        onRevokeShare={vi.fn()}
        onFetchRecipientsCount={onFetchRecipientsCount}
      />,
    );
    await openManage();

    expect(onFetchRecipientsCount).toHaveBeenCalledTimes(2);
    expect(
      await screen.findByRole('button', { name: 'Revoke access (5)' }),
    ).toBeTruthy();
  });

  it('keeps Revoke access in the Manage menu under dir="rtl"', async () => {
    document.documentElement.dir = 'rtl';
    try {
      render(
        <Header
          item={makeItem(CatalogEntityType.Toolset)}
          onRevokeShare={vi.fn()}
        />,
      );
      await openManage();
      expect(
        screen.getByRole('button', { name: 'Revoke access' }),
      ).toBeTruthy();
    } finally {
      document.documentElement.dir = 'ltr';
    }
  });

  it('renders Revoke access alongside Delete for an owned item', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onDelete={vi.fn()}
        onRevokeShare={vi.fn()}
      />,
    );
    await openManage();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Revoke access' })).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Remove from My List' }),
    ).toBeNull();
  });
});
