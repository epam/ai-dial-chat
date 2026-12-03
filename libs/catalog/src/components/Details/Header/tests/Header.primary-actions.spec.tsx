import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CatalogLimitStatus } from '../../../../models/item-details-data';
import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../../types/toolset-auth';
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
  it('shows the host-supplied type label for the item type', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        texts={{ entityTypeLabels: { [CatalogEntityType.Toolset]: 'Toolset' } }}
      />,
    );

    expect(screen.getByText('Toolset')).toBeTruthy();
    expect(screen.queryByText(CatalogEntityType.Toolset)).toBeNull();
  });

  it('keeps the raw type without a label for it', () => {
    render(<Header item={makeItem(CatalogEntityType.Model)} />);

    expect(screen.getByText(CatalogEntityType.Model)).toBeTruthy();
  });

  it('renders Use in chat for a Model item', () => {
    render(<Header item={makeItem(CatalogEntityType.Model)} />);
    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
  });

  it('renders Use in chat for an Application item', () => {
    render(<Header item={makeItem(CatalogEntityType.Agent)} />);
    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
  });

  it('renders Use in chat for a Prompt item', () => {
    render(<Header item={makeItem(CatalogEntityType.Prompt)} />);
    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
  });

  it('does not render Use in chat for a Toolset item', () => {
    render(<Header item={makeItem(CatalogEntityType.Toolset)} />);
    expect(screen.queryByRole('button', { name: 'Use in chat' })).toBeNull();
  });

  it('hides Use in chat when hasPrimaryAction is false', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        texts={{ hasPrimaryAction: false }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Use in chat' })).toBeNull();
  });

  it('uses the primary action visibility predicate', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        isPrimaryActionVisible={() => true}
      />,
    );
    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
  });

  it('uses primaryActionLabel for the primary action label', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        texts={{
          primaryActionLabel: 'Open chat',
        }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Open chat' })).toBeTruthy();
  });

  it('calls onUseInChat with the item when Use in chat is clicked', async () => {
    const onUseInChat = vi.fn();
    const item = makeItem(CatalogEntityType.Model);
    render(<Header item={item} onUseInChat={onUseInChat} />);
    await userEvent.click(screen.getByRole('button', { name: 'Use in chat' }));
    expect(onUseInChat).toHaveBeenCalledWith(item);
  });

  it('renders the Share button', () => {
    render(<Header item={makeItem(CatalogEntityType.Toolset)} />);
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('passes texts.shareLabel through to the Share button label', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        texts={{ shareLabel: 'Share this' }}
      />,
    );
    expect(screen.getByRole('button', { name: 'Share this' })).toBeTruthy();
  });
});

describe('Header — Download as primary action', () => {
  it('defaults to Download as the primary action for a Skill', async () => {
    render(
      <Header item={makeItem(CatalogEntityType.Skill)} onDownload={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use in chat' })).toBeNull();
  });

  it('does not promote Download for a Model regardless of onDownload', () => {
    render(
      <Header item={makeItem(CatalogEntityType.Model)} onDownload={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
  });

  it("Toolset's credentials swap takes precedence over Download", () => {
    render(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Toolset),
          credentials: {
            authenticationType: ToolsetAuthenticationType.ApiKey,
            userStatus: CredentialStatus.SignedOut,
          },
        }}
        onDownload={vi.fn()}
        isDownloadPrimary={() => true}
        onLogin={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'API key' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  });

  it('a host can suppress the default Skill promotion', async () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Skill)}
        onDownload={vi.fn()}
        isDownloadPrimary={() => false}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    await openManage();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('a host can promote Download for a non-Skill type', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Prompt)}
        onDownload={vi.fn()}
        isDownloadPrimary={(item) => item.type === CatalogEntityType.Prompt}
      />,
    );
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('never renders Download in both the primary slot and the Manage menu', async () => {
    render(
      <Header item={makeItem(CatalogEntityType.Skill)} onDownload={vi.fn()} />,
    );
    await openManageIfPresent();
    expect(screen.getAllByRole('button', { name: 'Download' })).toHaveLength(1);
  });

  it('disables the button and announces progress while a download is pending', async () => {
    let resolveDownload!: () => void;
    const onDownload = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDownload = resolve;
        }),
    );
    render(
      <Header
        item={makeItem(CatalogEntityType.Skill)}
        onDownload={onDownload}
      />,
    );
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');

    await userEvent.click(screen.getByRole('button', { name: 'Download' }));

    const button = screen.getByRole('button', {
      name: 'Download',
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).toBe('Downloading');

    resolveDownload();
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
  });

  it('ignores a second click while a download is already pending', async () => {
    // eslint-disable-next-line @typescript-eslint/no-empty-function -- a promise that never settles by design
    const onDownload = vi.fn(() => new Promise<void>(() => {}));
    render(
      <Header
        item={makeItem(CatalogEntityType.Skill)}
        onDownload={onDownload}
      />,
    );

    const button = screen.getByRole('button', { name: 'Download' });
    await userEvent.click(button);
    await userEvent.click(button);

    expect(onDownload).toHaveBeenCalledOnce();
  });

  it('re-enables the button after a successful download', async () => {
    const onDownload = vi.fn().mockResolvedValue(undefined);
    render(
      <Header
        item={makeItem(CatalogEntityType.Skill)}
        onDownload={onDownload}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Download' }));

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
  });

  it('re-enables the button after a failed download', async () => {
    const onDownload = vi.fn().mockRejectedValue(new Error('failed'));
    render(
      <Header
        item={makeItem(CatalogEntityType.Skill)}
        onDownload={onDownload}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Download' }));

    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
  });

  it('resets pending state when the item changes, without a stale call resurrecting it', async () => {
    let resolveDownload!: () => void;
    const onDownload = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveDownload = resolve;
        }),
    );
    const { rerender } = render(
      <Header
        item={makeItem(CatalogEntityType.Skill)}
        onDownload={onDownload}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(
      (screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    rerender(
      <Header
        item={{ ...makeItem(CatalogEntityType.Skill), id: 'other-skill' }}
        onDownload={onDownload}
      />,
    );
    expect(
      (screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    resolveDownload();
    await act(async () => {
      await Promise.resolve();
    });
    expect(
      (screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("the Manage-menu Download entry's fire-and-forget contract is unchanged", async () => {
    // eslint-disable-next-line @typescript-eslint/no-empty-function -- a promise that never settles by design
    const onDownload = vi.fn(() => new Promise<void>(() => {}));
    render(
      <Header
        item={makeItem(CatalogEntityType.Prompt)}
        onDownload={onDownload}
      />,
    );

    await openManage();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));

    expect(onDownload).toHaveBeenCalledOnce();
    /* No pending/disabled state exists for the Manage-menu path. */
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('Header', () => {
  describe('limit status', () => {
    it('renders no badge and keeps Use in chat enabled without limits data', () => {
      render(<Header item={makeItem(CatalogEntityType.Model)} />);
      expect(screen.queryByText('Running low')).toBeNull();
      expect(screen.queryByText('Limit reached')).toBeNull();
      const button = screen.getByRole('button', { name: 'Use in chat' });
      expect(button.hasAttribute('disabled')).toBe(false);
    });

    it('shows a "Running low" badge but keeps Use in chat enabled', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Model),
            details: {
              limits: { groups: [], status: CatalogLimitStatus.RunningLow },
            },
          }}
        />,
      );
      expect(screen.getByText('Running low')).toBeTruthy();
      const button = screen.getByRole('button', { name: 'Use in chat' });
      expect(button.hasAttribute('disabled')).toBe(false);
    });

    it('shows a "Limit reached" badge and disables Use in chat', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Model),
            details: {
              limits: { groups: [], status: CatalogLimitStatus.LimitReached },
            },
          }}
        />,
      );
      expect(screen.getByText('Limit reached')).toBeTruthy();
      expect(
        screen
          .getByRole('button', { name: 'Use in chat' })
          .hasAttribute('disabled'),
      ).toBe(true);
    });

    it('uses custom limit status labels from texts', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Model),
            details: {
              limits: { groups: [], status: CatalogLimitStatus.LimitReached },
            },
          }}
          texts={{ limitReachedLabel: 'No more requests' }}
        />,
      );
      expect(screen.getByText('No more requests')).toBeTruthy();
    });
  });
});

describe('Header — renderDetailsIdentity', () => {
  it('renders the host identity in place of the built-in one and keeps the action row', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        renderDetailsIdentity={({ item }) => (
          <div>Host identity of {item.name}</div>
        )}
      />,
    );

    expect(screen.getByText('Host identity of Claude')).toBeTruthy();
    expect(screen.queryByText(CatalogEntityType.Model)).toBeNull();
    expect(screen.getByRole('button', { name: 'Use in chat' })).toBeTruthy();
  });

  it('hands the host the limit status badge', () => {
    render(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Model),
          details: {
            limits: { groups: [], status: CatalogLimitStatus.RunningLow },
          },
        }}
        renderDetailsIdentity={({ statusBadge }) => <div>{statusBadge}</div>}
      />,
    );

    expect(screen.getByText('Running low')).toBeTruthy();
  });

  it('hands the host a folder path node only for an item in a folder', () => {
    const renderDetailsIdentity = vi.fn(() => <div />);
    const { rerender } = render(
      <Header
        item={makeItem(CatalogEntityType.Model)}
        renderDetailsIdentity={renderDetailsIdentity}
      />,
    );

    expect(renderDetailsIdentity).toHaveBeenLastCalledWith({
      item: expect.objectContaining({ id: '1' }),
      statusBadge: undefined,
      footer: undefined,
    });

    rerender(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Model),
          folder: ['Team', 'Docs'],
        }}
        renderDetailsIdentity={renderDetailsIdentity}
      />,
    );

    expect(renderDetailsIdentity).toHaveBeenLastCalledWith(
      expect.objectContaining({ footer: expect.anything() }),
    );
  });
});

describe('Header — direct link', () => {
  it('hides Copy link when getDirectLink is not provided', () => {
    render(<Header item={makeItem(CatalogEntityType.Agent)} />);

    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  });

  it('hides Copy link when getDirectLink returns undefined', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Agent)}
        getDirectLink={() => undefined}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
  });

  it('shows Copy link with the resolved link and the host label', () => {
    const getDirectLink = vi.fn(() => 'https://host/agents/a');
    const item = makeItem(CatalogEntityType.Agent);
    render(
      <Header
        item={item}
        getDirectLink={getDirectLink}
        texts={{ copyLinkLabel: 'Copy agent link' }}
      />,
    );

    const button = screen.getByRole('button', { name: 'Copy agent link' });
    expect(button.getAttribute('title')).toBe('https://host/agents/a');
    expect(getDirectLink).toHaveBeenCalledWith(item);
  });

  it('renders Copy link right after Use in chat', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Agent)}
        onUseInChat={vi.fn()}
        onShare={vi.fn()}
        getDirectLink={() => 'https://host/agents/a'}
      />,
    );

    const names = screen
      .getAllByRole('button')
      .map((button) => button.textContent);
    const useInChatIndex = names.indexOf('Use in chat');
    expect(useInChatIndex).toBeGreaterThanOrEqual(0);
    expect(names[useInChatIndex + 1]).toBe('Copy link');
  });

  it('keeps Copy link in a read-only header', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Agent)}
        getDirectLink={() => 'https://host/agents/a'}
        isReadonly
      />,
    );

    expect(screen.getByRole('button', { name: 'Copy link' })).toBeTruthy();
  });
});
