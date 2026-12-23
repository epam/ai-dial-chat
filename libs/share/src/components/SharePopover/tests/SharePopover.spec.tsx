import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHARE_CLASS } from '../../../constants/public-class-names';
import type { SharePopoverProps } from '../../../models/share-popover-props';
import { ShareLinkAccess } from '../../../types/share';
import SharePopover from '../SharePopover';

const { mockCopy } = vi.hoisted(() => ({ mockCopy: vi.fn() }));

/*
 * `useCodeCopy` is a real, separately-tested hook from `chat-shared`; this
 * fake reproduces just enough of its stateful shape (isCopied flips true on
 * copy()) so SharePopover's own copy-confirm UI can be exercised without
 * depending on the real clipboard write succeeding in jsdom.
 */
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-shared')>();
  return {
    ...actual,
    useCodeCopy: (_value: string) => {
      const [isCopied, setIsCopied] = useState(false);
      return {
        isCopied,
        copy: () => {
          mockCopy();
          setIsCopied(true);
        },
      };
    },
  };
});

const ITEM_URL = 'https://example.com/marketplace/share/gpt-4o';
const EXPIRY_NOTE = 'This link is active for 3 days.';

const makeProps = (
  overrides: Partial<SharePopoverProps> = {},
): SharePopoverProps => ({
  url: ITEM_URL,
  isLoading: false,
  error: null,
  access: [ShareLinkAccess.View],
  canEditAccess: true,
  onAccessChange: vi.fn(),
  onClose: vi.fn(),
  labels: { expiryNote: EXPIRY_NOTE },
  ...overrides,
});

describe('SharePopover', () => {
  const user = userEvent.setup({ delay: null });
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the link view by default with Can view access', () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    expect(screen.getByText('Share')).toBeTruthy();
    expect(screen.getByDisplayValue(ITEM_URL)).toBeTruthy();
    expect(screen.getByText(EXPIRY_NOTE)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Can view' })).toBeTruthy();
  });

  it('renders the link without an expiry note when expiryNote is undefined', () => {
    render(<SharePopover {...makeProps({ labels: {} })} />);

    expect(screen.getByDisplayValue(ITEM_URL)).toBeTruthy();
    expect(screen.queryByText(/This link is active/)).toBeNull();
  });

  it('shows the view-access visibility note by default', () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    expect(
      screen.getByText(
        'This deployment and its updates will be visible to users with the link.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        'Anyone with the link will be able to view and edit this deployment.',
      ),
    ).toBeNull();
  });

  it('shows the edit-access visibility note in both the link and QR views', async () => {
    render(
      <SharePopover
        {...makeProps({
          onClose,
          access: [ShareLinkAccess.View, ShareLinkAccess.Edit],
        })}
      />,
    );

    expect(
      screen.getByText(
        'Anyone with the link will be able to view and edit this deployment.',
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'QR' }));

    expect(
      screen.getByText(
        'Anyone with the link will be able to view and edit this deployment.',
      ),
    ).toBeTruthy();
  });

  it('calls onAccessChange with Edit when an access option is selected', async () => {
    const onAccessChange = vi.fn();
    render(<SharePopover {...makeProps({ onClose, onAccessChange })} />);

    await user.click(screen.getByRole('button', { name: 'Can view' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Can edit' }));

    expect(onAccessChange).toHaveBeenCalledWith([
      ShareLinkAccess.View,
      ShareLinkAccess.Edit,
    ]);
  });

  it('shows Can edit as the selected trigger label and checkmark when access starts as Edit', async () => {
    render(
      <SharePopover
        {...makeProps({
          onClose,
          access: [ShareLinkAccess.View, ShareLinkAccess.Edit],
        })}
      />,
    );

    const trigger = screen.getByRole('button', {
      name: 'Can edit',
    });
    expect(trigger).toBeTruthy();

    await user.click(trigger);

    const editOption = screen.getByRole('menuitemradio', { name: 'Can edit' });
    expect(editOption.getAttribute('aria-checked')).toBe('true');
  });

  it('sets the menu item label color on the access menu, which renders outside the popover', async () => {
    render(
      <SharePopover
        {...makeProps({
          onClose,
          styles: { colors: { menuItemLabel: 'red' } },
        })}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Can view' }));

    expect(
      screen.getByRole('menu').style.getPropertyValue('--shp-menu-item-label'),
    ).toBe('red');
    expect(
      screen
        .getByRole('dialog', { name: 'Share' })
        .style.getPropertyValue('--shp-menu-item-label'),
    ).toBe('');
  });

  it('moves focus to the first access option when the menu opens', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.click(screen.getByRole('button', { name: 'Can view' }));
    const viewOption = screen.getByRole('menuitemradio', { name: 'Can view' });

    await waitFor(() => expect(viewOption.matches(':focus')).toBe(true));
  });

  it('moves focus between access menu options with Arrow keys', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.click(screen.getByRole('button', { name: 'Can view' }));
    const viewOption = screen.getByRole('menuitemradio', { name: 'Can view' });
    const editOption = screen.getByRole('menuitemradio', { name: 'Can edit' });
    /*
     * The menu places its initial focus a tick after opening; wait for it so
     * that deferred focus does not land after the first key press.
     */
    await waitFor(() => expect(viewOption.matches(':focus')).toBe(true));

    await user.keyboard('{ArrowDown}');
    expect(editOption.matches(':focus')).toBe(true);

    await user.keyboard('{ArrowDown}');
    expect(viewOption.matches(':focus')).toBe(true);

    await user.keyboard('{ArrowUp}');
    expect(editOption.matches(':focus')).toBe(true);
  });

  it('traps Tab within the open access menu', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.click(screen.getByRole('button', { name: 'Can view' }));
    const viewOption = screen.getByRole('menuitemradio', { name: 'Can view' });
    const editOption = screen.getByRole('menuitemradio', { name: 'Can edit' });
    await waitFor(() => expect(viewOption.matches(':focus')).toBe(true));
    editOption.focus();

    await user.tab();
    expect(viewOption.matches(':focus')).toBe(true);

    await user.tab({ shift: true });
    expect(editOption.matches(':focus')).toBe(true);
  });

  it('shows the interactive access dropdown when canEditAccess is true', () => {
    render(<SharePopover {...makeProps({ onClose, canEditAccess: true })} />);

    expect(screen.getByRole('button', { name: 'Can view' })).toBeTruthy();
  });

  it('hides the access dropdown and shows a static Can view label when canEditAccess is false', () => {
    render(<SharePopover {...makeProps({ onClose, canEditAccess: false })} />);

    expect(screen.queryByRole('button', { name: 'Can view' })).toBeNull();
    expect(screen.getByText('Can view')).toBeTruthy();
  });

  it('never shows the edit-access visibility note when canEditAccess is false', () => {
    render(
      <SharePopover
        {...makeProps({
          onClose,
          canEditAccess: false,
          access: [ShareLinkAccess.View, ShareLinkAccess.Edit],
        })}
      />,
    );

    expect(
      screen.getByText(
        'This deployment and its updates will be visible to users with the link.',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        'Anyone with the link will be able to view and edit this deployment.',
      ),
    ).toBeNull();
  });

  it('shows the nested-items note only when supplied via labels', () => {
    const NESTED_ITEMS_NOTE =
      "Nested items such as prompts and files aren't shared automatically — share them separately so the app works correctly.";

    const { rerender } = render(<SharePopover {...makeProps({ onClose })} />);
    expect(screen.queryByText(NESTED_ITEMS_NOTE)).toBeNull();

    rerender(
      <SharePopover
        {...makeProps({
          onClose,
          labels: {
            expiryNote: EXPIRY_NOTE,
            nestedItemsNote: NESTED_ITEMS_NOTE,
          },
        })}
      />,
    );
    expect(screen.getByText(NESTED_ITEMS_NOTE).className).toContain(
      'dial-tiny-semi-text',
    );
  });

  it('shows a transient Copied confirmation after clicking Copy', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    const copyButton = screen.getByRole('button', { name: 'Copy' });
    await user.click(copyButton);

    expect(mockCopy).toHaveBeenCalledOnce();
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
  });

  it('announces Copied via an aria-live region after clicking Copy', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    /* The popover also keeps its (empty) loading status region mounted. */
    const regions = screen.getAllByRole('status');
    expect(regions.every((region) => region.textContent === '')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Copy' }));

    expect(
      regions.filter((region) => region.textContent === 'Copied'),
    ).toHaveLength(1);
  });

  it('swaps to the QR view and back, moving focus each time', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.click(screen.getByRole('button', { name: 'QR' }));

    expect(
      screen.getByRole('img', { name: 'QR code for the share link' }),
    ).toBeTruthy();
    expect(screen.queryByDisplayValue(ITEM_URL)).toBeNull();
    expect(screen.getByRole('button', { name: 'Link' }).matches(':focus')).toBe(
      true,
    );

    await user.click(screen.getByRole('button', { name: 'Link' }));

    expect(screen.getByDisplayValue(ITEM_URL)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'QR' }).matches(':focus')).toBe(
      true,
    );
  });

  it('keeps the access control and expiry note visible in the QR view', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.click(screen.getByRole('button', { name: 'QR' }));

    expect(screen.getByRole('button', { name: 'Can view' })).toBeTruthy();
    expect(
      screen.getByRole('img', { name: 'QR code for the share link' }),
    ).toBeTruthy();
    expect(screen.getByText(EXPIRY_NOTE)).toBeTruthy();
  });

  it('closes only the access dropdown on Escape while in the QR view', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.click(screen.getByRole('button', { name: 'QR' }));
    await user.click(screen.getByRole('button', { name: 'Can view' }));
    expect(screen.getByRole('menu')).toBeTruthy();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).toBeNull();
    expect(
      screen.getByRole('img', { name: 'QR code for the share link' }),
    ).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('returns to the link view on Escape from the QR view without closing', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.click(screen.getByRole('button', { name: 'QR' }));
    await user.keyboard('{Escape}');

    expect(screen.getByDisplayValue(ITEM_URL)).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('calls onClose on Escape from the link view', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('traps Tab within the popover, wrapping from the last control back to the first', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    const qrButton = screen.getByRole('button', { name: 'QR' });
    const copyButton = screen.getByRole('button', { name: 'Copy' });

    copyButton.focus();
    await user.tab();
    expect(qrButton.matches(':focus')).toBe(true);

    await user.tab({ shift: true });
    expect(copyButton.matches(':focus')).toBe(true);
  });

  it('moves Tab focus explicitly through every interior control, reaching Copy', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    const qrButton = screen.getByRole('button', { name: 'QR' });
    const accessTrigger = screen.getByRole('button', {
      name: 'Can view',
    });
    const linkInput = screen.getByRole('textbox', { name: 'Share link' });
    const copyButton = screen.getByRole('button', { name: 'Copy' });

    qrButton.focus();
    await user.tab();
    expect(accessTrigger.matches(':focus')).toBe(true);

    await user.tab();
    expect(linkInput.matches(':focus')).toBe(true);

    await user.tab();
    expect(copyButton.matches(':focus')).toBe(true);
  });

  it('moves focus to the first control in the popover when it mounts', () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    expect(screen.getByRole('button', { name: 'QR' }).matches(':focus')).toBe(
      true,
    );
  });

  it('moves focus into the popover when it mounts without a link', () => {
    render(
      <SharePopover
        {...makeProps({ onClose, url: undefined, isLoading: true })}
      />,
    );

    expect(screen.getByRole('button', { name: 'QR' }).matches(':focus')).toBe(
      true,
    );
  });

  it('shows an error state when the link could not be created', () => {
    render(
      <SharePopover
        {...makeProps({
          onClose,
          url: undefined,
          isLoading: false,
          error: new Error('network down'),
        })}
      />,
    );

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByDisplayValue(ITEM_URL)).toBeNull();
  });

  it('mounts the alert region while the link loads and fills it when the request fails', () => {
    const { rerender } = render(
      <SharePopover
        {...makeProps({ onClose, url: undefined, isLoading: true })}
      />,
    );
    const region = screen.getByRole('alert');
    expect(region.textContent).toBe('');

    rerender(
      <SharePopover
        {...makeProps({
          onClose,
          url: undefined,
          isLoading: false,
          error: new Error('network down'),
        })}
      />,
    );

    expect(screen.getByRole('alert')).toBe(region);
    expect(region.textContent).not.toBe('');
  });
});

describe('SharePopover — public class names', () => {
  /*
   * A lost public class fails silently: the build passes and a host's
   * stylesheet simply stops applying, so it is asserted here. The popover's
   * `aria-label` is its localisable title, so the role is the locator.
   */
  it('stamps the popover root', () => {
    render(<SharePopover {...makeProps()} />);

    expect(screen.getByRole('dialog').classList).toContain(SHARE_CLASS.popover);
  });
});

describe('SharePopover — QR actions', () => {
  const user = userEvent.setup({ delay: null });
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows Copy and Download under the QR code only in the QR view', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);

    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'QR' }));

    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });

  it('keeps the QR actions, disabled, while the link is loading', async () => {
    render(
      <SharePopover
        {...makeProps({ onClose, url: undefined, isLoading: true })}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'QR' }));

    expect(
      screen.getByRole('button', { name: 'Copy' }).matches(':disabled'),
    ).toBe(true);
    expect(
      screen.getByRole('button', { name: 'Download' }).matches(':disabled'),
    ).toBe(true);
    expect(
      screen.queryByRole('img', { name: 'QR code for the share link' }),
    ).toBeNull();
  });

  it('renders no QR actions when the link could not be created', () => {
    render(
      <SharePopover
        {...makeProps({
          onClose,
          url: undefined,
          error: new Error('network down'),
        })}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  });

  it('renders host-supplied QR action labels', async () => {
    render(
      <SharePopover
        {...makeProps({
          onClose,
          labels: {
            qrCopyButtonLabel: 'Kopieren',
            qrDownloadButtonLabel: 'Herunterladen',
          },
        })}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'QR' }));

    expect(screen.getByRole('button', { name: 'Kopieren' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Herunterladen' })).toBeTruthy();
  });

  it('reaches Copy and Download with Tab and wraps back to the header', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);
    await user.click(screen.getByRole('button', { name: 'QR' }));

    const copyButton = screen.getByRole('button', { name: 'Copy' });
    const downloadButton = screen.getByRole('button', { name: 'Download' });

    screen.getByRole('button', { name: 'Can view' }).focus();
    await user.tab();
    expect(copyButton.matches(':focus')).toBe(true);

    await user.tab();
    expect(downloadButton.matches(':focus')).toBe(true);

    await user.tab();
    expect(screen.getByRole('button', { name: 'Link' }).matches(':focus')).toBe(
      true,
    );
  });

  it('returns to the link view on Escape from Download without closing', async () => {
    render(<SharePopover {...makeProps({ onClose })} />);
    await user.click(screen.getByRole('button', { name: 'QR' }));

    screen.getByRole('button', { name: 'Download' }).focus();
    await user.keyboard('{Escape}');

    expect(screen.getByRole('textbox', { name: 'Share link' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('SharePopover — loading', () => {
  const user = userEvent.setup({ delay: null });
  const LOADING_TEXT = 'Creating share link…';

  const loadingProps = (overrides: Partial<SharePopoverProps> = {}) =>
    makeProps({ url: undefined, isLoading: true, ...overrides });
  const getBusyRegion = () =>
    // eslint-disable-next-line testing-library/no-node-access -- the busy container has no role of its own
    document.querySelector('[aria-busy="true"]');
  const getAnnouncements = () =>
    screen.getAllByRole('status').map((region) => region.textContent);

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the access control, the notes and Copy while the link loads, and draws only the link as a skeleton', () => {
    render(<SharePopover {...loadingProps()} />);

    expect(screen.getByRole('button', { name: 'Can view' })).toBeTruthy();
    expect(
      screen.getByText(
        'This deployment and its updates will be visible to users with the link.',
      ),
    ).toBeTruthy();
    /* A tooltip button stays focusable when disabled, so the kit marks it with aria-disabled. */
    expect(
      screen
        .getByRole('button', { name: 'Copy' })
        .getAttribute('aria-disabled'),
    ).toBe('true');
    expect(screen.queryByRole('textbox', { name: 'Share link' })).toBeNull();
    expect(screen.queryByText(EXPIRY_NOTE)).toBeNull();
    expect(getBusyRegion()).toBeTruthy();
  });

  it('announces the loading text once the skeleton is drawn, in a region mounted before it, and clears it when the link arrives', () => {
    vi.useFakeTimers();
    const { rerender } = render(<SharePopover {...loadingProps()} />);
    const regions = screen.getAllByRole('status');
    expect(getAnnouncements()).not.toContain(LOADING_TEXT);

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    const region = regions.find(
      (candidate) => candidate.textContent === LOADING_TEXT,
    );
    expect(region).toBeTruthy();

    rerender(<SharePopover {...makeProps()} />);
    act(() => {
      vi.advanceTimersByTime(
        SKELETON_MIN_DURATION_MS + SKELETON_REVEAL_DURATION_MS,
      );
    });

    expect(screen.getAllByRole('status')).toContain(region);
    expect(region?.textContent).toBe('');
  });

  it('announces nothing and draws no skeleton for a link that arrives within the show delay', () => {
    vi.useFakeTimers();
    const { rerender } = render(<SharePopover {...loadingProps()} />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS - 1);
    });

    rerender(<SharePopover {...makeProps()} />);

    expect(getBusyRegion()).toBeNull();
    expect(getAnnouncements().every((text) => text === '')).toBe(true);
    expect(screen.getByRole('textbox', { name: 'Share link' })).toBeTruthy();
  });

  it('keeps a drawn skeleton for its minimum time, then crossfades the link in', () => {
    vi.useFakeTimers();
    const { rerender } = render(<SharePopover {...loadingProps()} />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    rerender(<SharePopover {...makeProps()} />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
    });

    expect(screen.queryByRole('textbox', { name: 'Share link' })).toBeNull();
    expect(screen.queryByText(EXPIRY_NOTE)).toBeNull();
    expect(getAnnouncements()).toContain(LOADING_TEXT);

    act(() => {
      vi.advanceTimersByTime(1);
    });

    /* The crossfade: the link is in while the leaving skeleton still lies over it. */
    expect(screen.getByRole('textbox', { name: 'Share link' })).toBeTruthy();
    expect(screen.getByText(EXPIRY_NOTE)).toBeTruthy();
    expect(getBusyRegion()).toBeTruthy();
    expect(getAnnouncements()).not.toContain(LOADING_TEXT);
    const copyButton = screen.getByRole('button', { name: 'Copy' });
    expect(copyButton.hasAttribute('aria-disabled')).toBe(false);

    act(() => {
      vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS);
    });

    expect(getBusyRegion()).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Share link' })).toBeTruthy();
  });

  it('keeps the error back until a drawn skeleton has met its minimum time, then shows it with the access control still there', () => {
    vi.useFakeTimers();
    const { rerender } = render(<SharePopover {...loadingProps()} />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    rerender(
      <SharePopover
        {...loadingProps({ isLoading: false, error: new Error('down') })}
      />,
    );

    expect(screen.getByRole('alert').textContent).toBe('');

    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS);
    });

    expect(screen.getByRole('alert').textContent).not.toBe('');
    expect(screen.getByRole('button', { name: 'Can view' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });

  it('keeps the access control and shows the chosen level while the link for it is created', async () => {
    const onAccessChange = vi.fn();
    const { rerender } = render(
      <SharePopover {...makeProps({ onAccessChange })} />,
    );

    await user.click(screen.getByRole('button', { name: 'Can view' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Can edit' }));
    /* The host re-creates the link; until it arrives it still holds the previous one. */
    rerender(
      <SharePopover {...makeProps({ onAccessChange, isLoading: true })} />,
    );

    expect(onAccessChange).toHaveBeenCalledWith([
      ShareLinkAccess.View,
      ShareLinkAccess.Edit,
    ]);
    expect(screen.getByRole('button', { name: 'Can edit' })).toBeTruthy();
    expect(
      screen.getByText(
        'Anyone with the link will be able to view and edit this deployment.',
      ),
    ).toBeTruthy();
    expect(screen.queryByDisplayValue(ITEM_URL)).toBeNull();

    const editUrl = `${ITEM_URL}?edit`;
    rerender(
      <SharePopover
        {...makeProps({
          onAccessChange,
          url: editUrl,
          access: [ShareLinkAccess.View, ShareLinkAccess.Edit],
        })}
      />,
    );

    expect(screen.getByRole('button', { name: 'Can edit' })).toBeTruthy();
    expect(screen.getByDisplayValue(editUrl)).toBeTruthy();
  });
});

describe('SharePopover — dependenciesSlot', () => {
  const SLOT_TEXT = 'Included in the link';
  const LOADING_TEXT = 'Creating share link…';

  const getSlotContainer = () =>
    // eslint-disable-next-line testing-library/no-node-access -- the scroll container has no role of its own
    screen.getByText(SLOT_TEXT).parentElement as HTMLElement;

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the slot after the expiry note, below the link controls', () => {
    render(
      <SharePopover
        {...makeProps({ dependenciesSlot: <h2>{SLOT_TEXT}</h2> })}
      />,
    );

    const slot = screen.getByText(SLOT_TEXT);
    const expiry = screen.getByText(EXPIRY_NOTE);
    const link = screen.getByDisplayValue(ITEM_URL);
    expect(
      expiry.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      link.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });

  it('caps the slot height and makes it the only vertical scroller, its children keeping their content height, without overflowing sideways', () => {
    render(
      <SharePopover
        {...makeProps({ dependenciesSlot: <h2>{SLOT_TEXT}</h2> })}
      />,
    );

    const classNames = getSlotContainer().className.split(' ');
    expect(classNames).toEqual(
      expect.arrayContaining([
        'flex',
        'flex-col',
        'min-h-0',
        'max-w-full',
        'min-w-0',
        'overflow-x-clip',
        'overflow-y-auto',
        '*:shrink-0',
      ]),
    );
    expect(classNames).toContain('max-h-[40vh]');
    expect(classNames).not.toContain('overflow-x-hidden');
  });

  it('uses logical spacing only and hardcodes no color or typography in the slot container', () => {
    render(
      <SharePopover
        {...makeProps({ dependenciesSlot: <h2>{SLOT_TEXT}</h2> })}
      />,
    );

    const { className } = getSlotContainer();
    expect(className).not.toMatch(/(^|\s)-?(m|p)[lr]-|(^|\s)(left|right)-/);
    expect(className).not.toMatch(/(^|\s)(text|bg|border|font|dial)-/);
  });

  it('renders nothing extra without a slot', () => {
    render(<SharePopover {...makeProps()} />);

    expect(screen.queryByText(SLOT_TEXT)).toBeNull();
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- asserting the absence of the scroll container
    expect(document.querySelector('.overflow-y-auto')).toBeNull();
  });

  describe('keyboard access to the scroller', () => {
    const user = userEvent.setup({ delay: null });
    const REGION_NAME = 'What the link includes';
    const heights = { scroll: 100, client: 100 };
    const observers: {
      callback: ResizeObserverCallback;
      observe: ReturnType<typeof vi.fn>;
      disconnect: ReturnType<typeof vi.fn>;
    }[] = [];

    class FakeResizeObserver {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor(public callback: ResizeObserverCallback) {
        observers.push(this);
      }
    }

    const isScroller = (element: HTMLElement) =>
      element.className.includes('max-h-[40vh]');

    beforeEach(() => {
      observers.length = 0;
      heights.scroll = 100;
      heights.client = 100;
      vi.stubGlobal('ResizeObserver', FakeResizeObserver);
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(
        function (this: HTMLElement) {
          return isScroller(this) ? heights.scroll : 0;
        },
      );
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
        function (this: HTMLElement) {
          return isScroller(this) ? heights.client : 0;
        },
      );
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    const slot = (
      <>
        <h2>{SLOT_TEXT}</h2>
        <button type="button">Inside</button>
      </>
    );
    const triggerResize = () =>
      act(() => {
        for (const observer of observers) {
          observer.callback([], observer as unknown as ResizeObserver);
        }
      });

    it('is neither a region nor a tab stop while its content fits', () => {
      render(<SharePopover {...makeProps({ dependenciesSlot: slot })} />);

      expect(screen.queryByRole('region')).toBeNull();
      expect(getSlotContainer().hasAttribute('tabindex')).toBe(false);
      expect(getSlotContainer().hasAttribute('aria-label')).toBe(false);
    });

    it('is not a tab stop when it holds only a visually hidden live region', () => {
      render(
        <SharePopover
          {...makeProps({
            dependenciesSlot: <span className="sr-only">live</span>,
          })}
        />,
      );

      expect(screen.queryByRole('region')).toBeNull();
    });

    it('becomes a focusable region with the default name while its content overflows', () => {
      heights.scroll = 300;
      heights.client = 200;

      render(<SharePopover {...makeProps({ dependenciesSlot: slot })} />);

      const region = screen.getByRole('region', { name: REGION_NAME });
      expect(region.getAttribute('tabindex')).toBe('0');
      expect(region).toBe(getSlotContainer());
    });

    it('takes its name from labels.dependenciesRegionLabel', () => {
      heights.scroll = 300;
      heights.client = 200;

      render(
        <SharePopover
          {...makeProps({
            dependenciesSlot: slot,
            labels: { dependenciesRegionLabel: 'Included items' },
          })}
        />,
      );

      expect(
        screen.getByRole('region', { name: 'Included items' }),
      ).toBeTruthy();
    });

    it('follows the content: a region while it overflows, plain again once it fits', () => {
      render(<SharePopover {...makeProps({ dependenciesSlot: slot })} />);
      expect(screen.queryByRole('region')).toBeNull();

      heights.scroll = 300;
      heights.client = 200;
      triggerResize();
      expect(screen.getByRole('region', { name: REGION_NAME })).toBeTruthy();

      heights.scroll = 120;
      heights.client = 120;
      triggerResize();
      expect(screen.queryByRole('region')).toBeNull();
      expect(getSlotContainer().hasAttribute('tabindex')).toBe(false);
    });

    it('stops observing when the popover unmounts', () => {
      const { unmount } = render(
        <SharePopover {...makeProps({ dependenciesSlot: slot })} />,
      );
      const active = observers.filter(
        ({ observe }) => observe.mock.calls.length,
      );
      expect(active.length).toBeGreaterThan(0);

      unmount();

      for (const observer of active) {
        expect(observer.disconnect).toHaveBeenCalled();
      }
    });

    it('is part of the Tab cycle, between Copy and the controls inside it, while it overflows', async () => {
      heights.scroll = 300;
      heights.client = 200;
      render(<SharePopover {...makeProps({ dependenciesSlot: slot })} />);
      const copyButton = screen.getByRole('button', { name: 'Copy' });
      const region = screen.getByRole('region', { name: REGION_NAME });
      const inside = screen.getByRole('button', { name: 'Inside' });

      copyButton.focus();
      await user.tab();
      expect(region.matches(':focus')).toBe(true);
      await user.tab();
      expect(inside.matches(':focus')).toBe(true);
      await user.tab({ shift: true });
      expect(region.matches(':focus')).toBe(true);
    });

    it('is skipped by Tab while its content fits', async () => {
      render(<SharePopover {...makeProps({ dependenciesSlot: slot })} />);
      const copyButton = screen.getByRole('button', { name: 'Copy' });
      const inside = screen.getByRole('button', { name: 'Inside' });

      copyButton.focus();
      await user.tab();

      expect(inside.matches(':focus')).toBe(true);
    });
  });

  it('does not repeat the slot text in its own status region while the link loads', () => {
    vi.useFakeTimers();
    render(
      <SharePopover
        {...makeProps({
          url: undefined,
          isLoading: true,
          dependenciesSlot: <h2>{SLOT_TEXT}</h2>,
        })}
      />,
    );
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    const announcements = screen
      .getAllByRole('status')
      .map((region) => region.textContent);
    expect(announcements).toContain(LOADING_TEXT);
    expect(announcements.some((text) => text?.includes(SLOT_TEXT))).toBe(false);
  });
});
