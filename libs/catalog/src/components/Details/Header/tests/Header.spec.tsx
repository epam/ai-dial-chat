import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  cloneElement,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../../models/catalog-item';
import { CatalogLimitStatus } from '../../../../models/item-details-data';
import {
  CredentialsLevel,
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../../types/toolset-auth';
import { Header } from '../Header';

vi.mock('@epam/ai-dial-ui-kit', () => ({
  DropdownOverlayRole: { Menu: 'menu', Dialog: 'dialog', None: 'none' },
  LiveRegionPoliteness: { Polite: 'polite', Assertive: 'assertive' },
  LiveRegionElement: { Div: 'div', Span: 'span', P: 'p' },
  LiveRegion: ({
    politeness = 'polite',
    visuallyHidden,
    as: Tag = 'div',
    atomic,
    className,
    children,
    ...rest
  }: {
    politeness?: string;
    visuallyHidden?: boolean;
    as?: 'div' | 'span' | 'p';
    atomic?: boolean;
  } & React.HTMLAttributes<HTMLElement>) => (
    <Tag
      {...rest}
      role={politeness === 'assertive' ? 'alert' : 'status'}
      aria-live={politeness as 'polite' | 'assertive'}
      aria-atomic={atomic}
      className={visuallyHidden ? 'sr-only' : className}
    >
      {children}
    </Tag>
  ),
  DIAL_KIT_ICON_STROKE: 1.5,
  CaptionText: ({ id, text }: { id?: string; text?: string }) =>
    text ? <span id={id}>{text}</span> : null,
  ErrorText: ({ text }: { text?: string }) =>
    text ? <span>{text}</span> : null,
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  Spinner: () => <svg />,
  FolderPath: () => <div />,
  PrimaryButton: ({
    label,
    onClick,
    disabled,
    className,
    'aria-busy': ariaBusy,
  }: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    className?: string;
    'aria-busy'?: boolean;
  }) => (
    <button
      data-variant="primary"
      className={className}
      onClick={onClick}
      disabled={disabled}
      aria-busy={ariaBusy}
    >
      {label}
    </button>
  ),
  NeutralButton: ({
    label,
    onClick,
    onMouseEnter,
    onFocus,
    className,
  }: {
    label: string;
    onClick: () => void;
    onMouseEnter?: () => void;
    onFocus?: () => void;
    className?: string;
  }) => (
    <button
      data-variant="neutral"
      className={className}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onFocus={onFocus}
    >
      {label}
    </button>
  ),
  DangerButton: ({
    label,
    onClick,
    onMouseEnter,
    onFocus,
  }: {
    label: string;
    onClick: () => void;
    onMouseEnter?: () => void;
    onFocus?: () => void;
  }) => (
    <button
      data-variant="danger"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onFocus={onFocus}
    >
      {label}
    </button>
  ),
  NeutralIconButton: ({
    'aria-label': ariaLabel,
    icon,
    onClick,
    onMouseEnter,
    onFocus,
  }: {
    'aria-label'?: string;
    icon?: ReactNode;
    onClick?: () => void;
    onMouseEnter?: () => void;
    onFocus?: () => void;
  }) => (
    <button
      aria-label={ariaLabel}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onFocus={onFocus}
    >
      {icon}
    </button>
  ),
  Dropdown: ({
    children,
    items,
    open,
    onOpenChange,
    renderOverlay,
    overlayRole,
    overlayAriaLabel,
  }: {
    children: ReactElement<{ onClick?: () => void }>;
    overlayRole?: string;
    overlayAriaLabel?: string;
    items?: Array<{
      key: string;
      label: ReactNode;
      disabled?: boolean;
      onClick?: () => void;
    }>;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    renderOverlay?: () => ReactNode;
  }) => {
    const [internalOpen, setInternalOpen] = useState(false);
    const isOpen = open ?? internalOpen;
    const toggle = () => {
      const next = !isOpen;
      setInternalOpen(next);
      onOpenChange?.(next);
    };
    return (
      <div>
        {cloneElement(children, { onClick: toggle })}
        {isOpen &&
          items?.map((item) => (
            <button
              key={item.key}
              disabled={item.disabled}
              onClick={item.onClick}
            >
              {item.label}
            </button>
          ))}
        {isOpen &&
          renderOverlay &&
          (overlayRole === 'dialog' ? (
            <div role="dialog" aria-label={overlayAriaLabel}>
              {renderOverlay()}
            </div>
          ) : (
            renderOverlay()
          ))}
      </div>
    );
  },
}));
vi.mock('@tabler/icons-react', () => ({
  IconArrowRight: () => <svg />,
  IconChevronDown: () => <svg />,
  IconDots: ({ size }: { size?: number }) => <span>{`dots icon ${size}`}</span>,
  IconDownload: () => <svg />,
  IconKey: () => <svg />,
  IconLogin: () => <svg />,
  IconLogout: () => <svg />,
  IconPencil: () => <svg />,
  IconPlayerPlayFilled: () => <svg />,
  IconShare: () => <svg />,
  IconTrashX: () => <svg />,
  IconUserOff: () => <svg />,
  IconWorldOff: () => <svg />,
  IconWorldShare: () => <svg />,
}));
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  EntityHeader: ({
    item,
    statusBadge,
    typeLabel,
  }: {
    item: CatalogItem;
    statusBadge?: ReactNode;
    typeLabel?: string;
  }) => (
    <div>
      <span>{typeLabel ?? item.type}</span>
      {item.name}
      {statusBadge}
    </div>
  ),
}));
vi.mock('../ShareButton/ShareButton', () => ({
  ShareButton: ({ label }: { label?: string }) => (
    <button>{label ?? 'Share'}</button>
  ),
}));
vi.mock('../HeaderCopyLinkButton', () => ({
  HeaderCopyLinkButton: ({ link, label }: { link: string; label: string }) => (
    <button title={link}>{label}</button>
  ),
}));
vi.mock('../CredentialsApiKeyOverlay/CredentialsApiKeyOverlay', () => ({
  CredentialsApiKeyOverlay: ({
    level,
    status,
  }: {
    level: 'USER' | 'GLOBAL';
    status?: 'SIGNED_IN' | 'SIGNED_OUT' | 'FAILED';
  }) => (
    <div>
      {status === 'SIGNED_IN' ? 'Delete' : 'Add'} {level} popover content
    </div>
  ),
}));

const makeItem = (type: CatalogEntityType): CatalogItem => ({
  id: '1',
  type,
  name: 'Claude',
  version: '1',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
  isMyApp: true,
});

const openManage = async (label = 'Manage') => {
  await userEvent.click(screen.getByRole('button', { name: label }));
};

/*
 * The overflow trigger only exists once two or more actions survive
 * filtering — a lone one is promoted to a button in the action row — so a
 * test that asserts an action is nowhere has to cope with either surface.
 */
const openManageIfPresent = async () => {
  const trigger = screen.queryByRole('button', { name: 'Manage' });
  if (trigger) await userEvent.click(trigger);
};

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

  it('does not render Publish for a Prompt item by default', async () => {
    render(<Header item={makeItem(CatalogEntityType.Prompt)} />);
    await openManageIfPresent();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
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

  const makeSharedItem = (type = CatalogEntityType.Toolset): CatalogItem => ({
    ...makeItem(type),
    isMyApp: false,
    sharedWithMe: true,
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

  it('draws the Manage trigger icon at the large icon size', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onRevokeShare={vi.fn()}
      />,
    );

    expect(screen.getByText('dots icon 24')).toBeTruthy();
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

  it('uses manageActionLabel for the Manage button accessible name', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        texts={{ manageActionLabel: 'More actions' }}
      />,
    );
    expect(screen.getByRole('button', { name: 'More actions' })).toBeTruthy();
  });

  it('does not render a credentials button when the item has no credentials', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Toolset)}
        onLogin={vi.fn()}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
  });

  it('does not render a credentials button when authenticationType is NONE', () => {
    render(
      <Header
        item={{
          ...makeItem(CatalogEntityType.Toolset),
          credentials: { authenticationType: ToolsetAuthenticationType.None },
        }}
        onLogin={vi.fn()}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
  });

  describe('OAuth authentication', () => {
    it('renders Log in when not signed in at any level', () => {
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
        />,
      );
      expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
    });

    it('renders Log out when signed in at USER level', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
    });

    it('renders Log out with the same neutral style as Log in, not a danger style', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      const logoutButton = screen.getByRole('button', { name: 'Log out' });
      expect(logoutButton.dataset.variant).toBe('neutral');
      /* The fixed width this action used to carry moved to the credentials
         sub-view's rows, where two stacked buttons need to line up. */
      expect(logoutButton.className ?? '').not.toContain('w-28');
    });

    it('still renders plain "Log in" for a public item not signed in at USER level (org fallback is conveyed by the banner, not the button)', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              isPublic: true,
              globalStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: 'Login with my creds' }),
      ).toBeNull();
    });

    it('renders Manage credentials when isManageableByAdmin is true', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'Manage credentials' }),
      ).toBeTruthy();
    });

    it('calls onOpenCredentialsManagement when Manage credentials is clicked', async () => {
      const onOpenCredentialsManagement = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
          onOpenCredentialsManagement={onOpenCredentialsManagement}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Manage credentials' }),
      );
      expect(onOpenCredentialsManagement).toHaveBeenCalledOnce();
    });

    it('calls onLogin directly at GLOBAL level when Log in is clicked on a private toolset', async () => {
      const onLogin = vi.fn();
      const item = {
        ...makeItem(CatalogEntityType.Toolset),
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          userStatus: CredentialStatus.SignedOut,
        },
      };
      render(<Header item={item} onLogin={onLogin} />);
      await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
      expect(onLogin).toHaveBeenCalledWith(item, {
        level: CredentialsLevel.Global,
      });
    });

    it('calls onLogin directly at USER level when Log in is clicked on a public toolset', async () => {
      const onLogin = vi.fn();
      const item = {
        ...makeItem(CatalogEntityType.Toolset),
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isPublic: true,
          userStatus: CredentialStatus.SignedOut,
        },
      };
      render(<Header item={item} onLogin={onLogin} />);
      await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
      expect(onLogin).toHaveBeenCalledWith(item, {
        level: CredentialsLevel.User,
      });
    });

    it('renders the credentials button as the primary action, first in the action row, for a Toolset item', () => {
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
        />,
      );

      const buttons = screen.getAllByRole('button');
      expect(buttons[0].textContent).toBe('Log in');
      expect(buttons[0].dataset.variant).toBe('primary');
    });

    it('keeps the credentials button as a non-primary, non-leading action for a non-Toolset item', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Agent),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );

      const logInButton = screen.getByRole('button', { name: 'Log in' });
      expect(logInButton.dataset.variant).toBe('neutral');
    });

    it('calls onRequestLogout instead of logging in directly when signed in', async () => {
      const onLogin = vi.fn();
      const onRequestLogout = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.OAuth,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
          onLogin={onLogin}
          onRequestLogout={onRequestLogout}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
      expect(onRequestLogout).toHaveBeenCalledOnce();
      expect(onLogin).not.toHaveBeenCalled();
    });
  });

  describe('API-key authentication', () => {
    it('renders "API key" when not signed in, instead of generic Log in wording', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(screen.getByRole('button', { name: 'API key' })).toBeTruthy();
    });

    it('renders "Change API key" when signed in', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'Change API key' }),
      ).toBeTruthy();
    });

    it('renders the "API key" trigger as the primary (call-to-action) style before a key is added', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'API key' }).dataset.variant,
      ).toBe('primary');
    });

    it('drops the "Change API key" trigger to the low-emphasis style once a key is configured', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      const trigger = screen.getByRole('button', { name: 'Change API key' });
      expect(trigger.dataset.variant).toBe('neutral');
    });

    it('opens the personal API-key popover instead of calling onLogin directly', async () => {
      const onLogin = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={onLogin}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'API key' }));
      expect(onLogin).not.toHaveBeenCalled();
      expect(screen.getByText('Add GLOBAL popover content')).toBeTruthy();
    });

    it('opens the API key popover as a dialog named by its title', async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedOut,
            },
          }}
          onLogin={vi.fn()}
          texts={{ personalApiKeyPanelTitle: 'Your API key' }}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'API key' }));
      expect(screen.getByRole('dialog', { name: 'Your API key' })).toBeTruthy();
    });

    it('opens the popover showing the delete affordance when already signed in', async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              userStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Change API key' }),
      );
      expect(screen.getByText('Delete USER popover content')).toBeTruthy();
    });

    it("manages the owner's GLOBAL key in the popover of a private toolset signed in globally", async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              globalStatus: CredentialStatus.SignedIn,
            },
          }}
          onLogout={vi.fn()}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Change API key' }),
      );
      expect(screen.getByText('Delete GLOBAL popover content')).toBeTruthy();
    });

    it('adds a personal USER key in the popover of a public toolset', async () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              isPublic: true,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      await userEvent.click(screen.getByRole('button', { name: 'API key' }));
      expect(screen.getByText('Add USER popover content')).toBeTruthy();
    });

    it('renders Manage API keys when isManageableByAdmin is true', () => {
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
        />,
      );
      expect(
        screen.getByRole('button', { name: 'Manage API keys' }),
      ).toBeTruthy();
    });

    it('calls onOpenCredentialsManagement instead of opening a popover for Manage API keys', async () => {
      const onOpenCredentialsManagement = vi.fn();
      render(
        <Header
          item={{
            ...makeItem(CatalogEntityType.Toolset),
            credentials: {
              authenticationType: ToolsetAuthenticationType.ApiKey,
              isManageableByAdmin: true,
            },
          }}
          onLogin={vi.fn()}
          onOpenCredentialsManagement={onOpenCredentialsManagement}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Manage API keys' }),
      );
      expect(onOpenCredentialsManagement).toHaveBeenCalledOnce();
      expect(screen.queryByText(/popover content/)).toBeNull();
    });
  });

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

/*
 * Which of Share and Publish sits in the action row and which sits in the
 * Manage menu is host-configurable. The defaults are the historical
 * arrangement (covered above); these cover the opt-in swap.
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
    /* No Publish button to hover, so the Manage trigger has to keep the
     * lookup alive or "Unpublish" could never resolve. */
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

    /* Delete is the only entry, but the recipient count is what decides
     * whether a second one joins it, so the trigger stays put. */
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

    /* Without a rule nothing resolves the history up front, so the entry
     * could still be settling under a hover and the trigger holds. */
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

    /* Hovering settles the count at zero, so Delete is once again the only
     * entry — and the trigger the pointer is on must not become it. */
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
    /* The host resolves the item's details and Download drops away, leaving
     * a single entry behind — with the menu open, it stays an entry. */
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

describe('Header — direct link', () => {
  it('hides the direct-link Share when getDirectLink is not provided', () => {
    render(<Header item={makeItem(CatalogEntityType.Agent)} />);

    expect(screen.queryByTitle(/^https:/)).toBeNull();
  });

  it('hides the direct-link Share when getDirectLink returns undefined', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Agent)}
        getDirectLink={() => undefined}
      />,
    );

    expect(screen.queryByTitle(/^https:/)).toBeNull();
  });

  it('shows the direct-link Share with the resolved link and the host label', () => {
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

  it('renders the direct-link Share right after Use in chat', () => {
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
    const titles = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('title'));
    const useInChatIndex = names.indexOf('Use in chat');
    expect(useInChatIndex).toBeGreaterThanOrEqual(0);
    expect(titles[useInChatIndex + 1]).toBe('https://host/agents/a');
  });

  it('keeps the direct-link Share in a read-only header', () => {
    render(
      <Header
        item={makeItem(CatalogEntityType.Agent)}
        getDirectLink={() => 'https://host/agents/a'}
        isReadonly
      />,
    );

    expect(screen.getByTitle('https://host/agents/a')).toBeTruthy();
  });
});
