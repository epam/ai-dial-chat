import { PublishHistoryEntry } from '@epam/ai-dial-publish-panel';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DetailsPanel } from '../DetailsPanel';
import { folderItems, item, renderPanel } from './details-panel-fixtures';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./details-panel-mocks')).mockTablerIcons(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockChatShared(importOriginal),
);
vi.mock('../../StarToggleButton/StarToggleButton', async () =>
  (await import('./details-panel-mocks')).mockStarToggleButton(),
);
vi.mock('../Header/Header', async () =>
  (await import('./details-panel-mocks')).mockHeader(),
);
vi.mock('../Credentials/CredentialsBanner/CredentialsBanner', async () =>
  (await import('./details-panel-mocks')).mockCredentialsBanner(),
);
vi.mock(
  '../Credentials/CredentialsManagementPanel/CredentialsManagementPanel',
  async () =>
    (await import('./details-panel-mocks')).mockCredentialsManagementPanel(),
);
vi.mock('../TabsContent/About', async () =>
  (await import('./details-panel-mocks')).mockAboutTab(),
);
vi.mock('../TabsContent/Overview', async () =>
  (await import('./details-panel-mocks')).mockOverview(),
);
vi.mock('../TabsContent/Pricing', async () =>
  (await import('./details-panel-mocks')).mockPricing(),
);
vi.mock('../TabsContent/Limits/Limits', async () =>
  (await import('./details-panel-mocks')).mockLimitsTab(),
);
vi.mock('../TabsContent/Tools/Tools', async () =>
  (await import('./details-panel-mocks')).mockTools(),
);
vi.mock('../ApiDetails', async () =>
  (await import('./details-panel-mocks')).mockApiDetails(),
);
vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockPublishPanel(importOriginal),
);

describe('DetailsPanel — Unpublish', () => {
  const historyEntry = (folderPath: string[]) => ({
    folderPath,
    publishedAt: 1_700_000_000_000,
    version: '1',
  });

  const openManageMenu = () =>
    userEvent.click(screen.getByRole('button', { name: 'ManageMenuIntent' }));

  const openUnpublishConfirmation = async () => {
    await openManageMenu();
    await userEvent.click(
      await screen.findByRole('button', { name: 'UnpublishTrigger' }),
    );
  };

  const isConfirmDisabled = () =>
    screen.getByRole('button', { name: 'Unpublish' }).hasAttribute('disabled');

  const hasCheckedRadio = () =>
    screen
      .getAllByRole('radio')
      .some((radio) => (radio as HTMLInputElement).checked);

  it('withholds the entry until the history lookup resolves', async () => {
    let resolveHistory: (entries: PublishHistoryEntry[]) => void = () => {
      /* replaced synchronously by the promise executor below */
    };
    const getPublishHistory = vi.fn(
      () =>
        new Promise<PublishHistoryEntry[]>((resolve) => {
          resolveHistory = resolve;
        }),
    );
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    await openManageMenu();
    expect(
      screen.queryByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeNull();

    await act(async () => {
      resolveHistory([historyEntry(['Shared'])]);
    });

    expect(
      screen.getByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
  });

  it('hides the entry for a never-published item', async () => {
    renderPanel({
      getPublishHistory: vi.fn().mockResolvedValue([]),
      onUnpublish: vi.fn(),
    });

    await openManageMenu();

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'UnpublishTrigger' }),
      ).toBeNull(),
    );
  });

  it('hides the entry when the history lookup fails and retries on the next open', async () => {
    const getPublishHistory = vi
      .fn()
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce([historyEntry(['Shared'])]);
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    await openManageMenu();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'UnpublishTrigger' }),
      ).toBeNull(),
    );

    await openManageMenu();

    expect(
      await screen.findByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
    expect(getPublishHistory).toHaveBeenCalledTimes(2);
  });

  /*
   * [#9500](https://github.com/epam/ai-dial-chat/issues/9500): the header
   * holds its Manage slot back until the up-front lookup settles, so a failed
   * lookup must settle too or every other entry stays hidden with Unpublish.
   */
  it('settles the up-front lookup with no folder when it fails', async () => {
    renderPanel({
      getPublishHistory: vi.fn().mockRejectedValue(new Error('503')),
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => true,
    });

    expect(await screen.findByText('PublishHistorySettled')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeNull();
  });

  it('requests the history up front for an item the host calls unpublishable', async () => {
    const getPublishHistory = vi
      .fn()
      .mockResolvedValue([historyEntry(['Shared'])]);
    renderPanel({
      getPublishHistory,
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => true,
    });

    expect(
      await screen.findByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
    expect(getPublishHistory).toHaveBeenCalledOnce();
  });

  it('requests the history up front again for the next unpublishable item', async () => {
    const getPublishHistory = vi.fn().mockResolvedValue([]);
    const props = {
      getPublishHistory,
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => true,
    };
    const { rerender } = renderPanel(props);
    await waitFor(() => expect(getPublishHistory).toHaveBeenCalledOnce());

    const nextItem = { ...item, id: `${item.id}-next` };
    rerender(
      <DetailsPanel
        item={nextItem}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
        {...props}
      />,
    );

    await waitFor(() =>
      expect(getPublishHistory).toHaveBeenLastCalledWith(nextItem),
    );
  });

  it('leaves the history unrequested until reached for when the host has no unpublish rule', () => {
    const getPublishHistory = vi.fn().mockResolvedValue([]);
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    expect(getPublishHistory).not.toHaveBeenCalled();
  });

  it('issues the history lookup once per item across the menu and the publish view', async () => {
    const getPublishHistory = vi
      .fn()
      .mockResolvedValue([historyEntry(['Shared'])]);
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    await openManageMenu();
    await openManageMenu();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(getPublishHistory).toHaveBeenCalledOnce());
  });

  it('hides the entry when the host rule says no, even with resolved history', async () => {
    renderPanel({
      getPublishHistory: vi.fn().mockResolvedValue([historyEntry(['Shared'])]),
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => false,
    });

    await openManageMenu();

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'UnpublishTrigger' }),
      ).toBeNull(),
    );
  });

  it('names the single published folder and enables confirm immediately', async () => {
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([historyEntry(['Organization', 'Data Science'])]),
      onUnpublish: vi.fn(),
    });

    await openUnpublishConfirmation();

    expect(screen.getByText(/Organization\/Data Science/)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(isConfirmDisabled()).toBe(false);
  });

  it('requires a choice when the item is published to several folders', async () => {
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([
          historyEntry(['Organization', 'Data Science']),
          historyEntry(['Shared']),
        ]),
      onUnpublish: vi.fn(),
    });

    await openUnpublishConfirmation();

    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(hasCheckedRadio()).toBe(false);
    expect(isConfirmDisabled()).toBe(true);

    await userEvent.click(screen.getByRole('radio', { name: 'Shared' }));

    expect(isConfirmDisabled()).toBe(false);
  });

  it('reports the chosen folder as path segments', async () => {
    const onUnpublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([
          historyEntry(['Organization', 'Data Science']),
          historyEntry(['Shared']),
        ]),
      onUnpublish,
    });

    await openUnpublishConfirmation();
    await userEvent.click(
      screen.getByRole('radio', { name: 'Organization/Data Science' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

    expect(onUnpublish).toHaveBeenCalledWith(item, [
      'Organization',
      'Data Science',
    ]);
  });

  it('discards the folder choice when the confirmation is cancelled', async () => {
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([
          historyEntry(['Organization', 'Data Science']),
          historyEntry(['Shared']),
        ]),
      onUnpublish: vi.fn(),
    });

    await openUnpublishConfirmation();
    await userEvent.click(screen.getByRole('radio', { name: 'Shared' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openUnpublishConfirmation();

    expect(hasCheckedRadio()).toBe(false);
    expect(isConfirmDisabled()).toBe(true);
  });

  it('keeps the panel open and the folder published after a successful request', async () => {
    const onClose = vi.fn();
    const onUnpublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({
      onClose,
      getPublishHistory: vi.fn().mockResolvedValue([historyEntry(['Shared'])]),
      onUnpublish,
    });

    await openUnpublishConfirmation();
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

    await waitFor(() => expect(onUnpublish).toHaveBeenCalledOnce());
    expect(onClose).not.toHaveBeenCalled();
    /* The removal is pending approval, so the folder still reads as published. */
    expect(
      screen.getByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
  });

  it('renders no error text of its own when the request rejects', async () => {
    const onUnpublish = vi.fn().mockRejectedValue(new Error('403'));
    renderPanel({
      getPublishHistory: vi.fn().mockResolvedValue([historyEntry(['Shared'])]),
      onUnpublish,
    });

    await openUnpublishConfirmation();
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

    await waitFor(() => expect(onUnpublish).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
  });
});
