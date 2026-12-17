import {
  cloneElement,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { CatalogItem } from '../../../../models/catalog-item';

/*
 * Mock factories shared by the `Header.*.spec.tsx` files. `vi.mock` is
 * hoisted only within the file that calls it, so every spec keeps its own
 * `vi.mock` lines and takes the factory body from here. This module imports
 * only `react` and types, never a module it mocks or the `Header` itself.
 */

/*
 * Explicit return type for factories that spread `importOriginal()`: the
 * inferred type is the whole mocked module, which declaration emit
 * (`tsc --build`, `emitDeclarationOnly`) cannot name.
 */
type ModuleMock = Promise<Record<string, unknown>>;

export const mockUiKit = () => ({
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
    className,
    icon,
    onClick,
    onMouseEnter,
    onFocus,
  }: {
    'aria-label'?: string;
    className?: string;
    icon?: ReactNode;
    onClick?: () => void;
    onMouseEnter?: () => void;
    onFocus?: () => void;
  }) => (
    <button
      aria-label={ariaLabel}
      className={className}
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
});

export const mockTablerIcons = () => ({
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
  IconTool: () => <svg />,
  IconTrashX: () => <svg />,
  IconUserOff: () => <svg />,
  IconWorldOff: () => <svg />,
  IconWorldShare: () => <svg />,
});

export const mockChatShared = async (
  importOriginal: <T>() => Promise<T>,
): ModuleMock => ({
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
});

export const mockShareButton = () => ({
  ShareButton: ({ label }: { label?: string }) => (
    <button>{label ?? 'Share'}</button>
  ),
});

export const mockHeaderCopyLinkButton = () => ({
  HeaderCopyLinkButton: ({ link, label }: { link: string; label: string }) => (
    <button title={link}>{label}</button>
  ),
});

export const mockCredentialsApiKeyOverlay = () => ({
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
});
