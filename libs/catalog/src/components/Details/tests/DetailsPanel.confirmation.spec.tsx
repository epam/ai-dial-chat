import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../types/toolset-auth';
import { DetailsPanel } from '../DetailsPanel';
import { item, makeItem, renderPanel } from './details-panel-fixtures';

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

describe('DetailsPanel', () => {
  describe('Download action', () => {
    const DOWNLOAD_TRIGGER = 'DownloadTrigger';

    it('forwards onDownload to the header', async () => {
      const onDownload = vi.fn();
      renderPanel({ onDownload });

      await userEvent.click(
        screen.getByRole('button', { name: DOWNLOAD_TRIGGER }),
      );

      expect(onDownload).toHaveBeenCalledWith(item);
    });

    it('exposes no download action when onDownload is absent', () => {
      renderPanel();
      expect(
        screen.queryByRole('button', { name: DOWNLOAD_TRIGGER }),
      ).toBeNull();
    });

    it('forwards isDownloadVisible so the header can hide the action', () => {
      renderPanel({ onDownload: vi.fn(), isDownloadVisible: () => false });
      expect(
        screen.queryByRole('button', { name: DOWNLOAD_TRIGGER }),
      ).toBeNull();
    });

    it('keeps the details content in place after a download, with no confirmation step', async () => {
      renderPanel({ onDownload: vi.fn() });

      await userEvent.click(
        screen.getByRole('button', { name: DOWNLOAD_TRIGGER }),
      );

      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });
  });

  describe('Confirmation sub-view', () => {
    const UNSHARE_TRIGGER = 'UnshareTrigger';
    const DELETE_TRIGGER = 'DeleteTrigger';
    const LOGOUT_TRIGGER = 'LogoutTrigger';
    const REVOKE_TRIGGER = 'RevokeShareTrigger';
    const UNSHARE_CONFIRM = 'Remove from My List';
    const DELETE_CONFIRM = 'Delete';
    const LOGOUT_CONFIRM = 'Log out';
    const REVOKE_CONFIRM = 'Revoke access';

    const openUnshare = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_TRIGGER }),
      );
    };

    const openRevokeShare = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: REVOKE_TRIGGER }),
      );
    };

    it('does not expose the removal action when onUnshare is absent', () => {
      renderPanel();
      expect(
        screen.queryByRole('button', { name: UNSHARE_TRIGGER }),
      ).toBeNull();
    });

    it('does not expose the delete action when onDelete is absent', () => {
      renderPanel();
      expect(screen.queryByRole('button', { name: DELETE_TRIGGER })).toBeNull();
    });

    it('forwards isRevokeShareVisible so the header can hide the revoke action', () => {
      renderPanel({
        onRevokeShare: vi.fn(),
        isRevokeShareVisible: () => false,
      });
      expect(screen.queryByRole('button', { name: REVOKE_TRIGGER })).toBeNull();
    });

    it('replaces the details content with the confirmation instead of overlaying a popup', async () => {
      renderPanel({ onUnshare: vi.fn() });
      expect(screen.getByRole('tablist')).toBeTruthy();

      await openUnshare();

      expect(screen.queryByRole('tablist')).toBeNull();
      expect(
        screen.queryByRole('button', { name: UNSHARE_TRIGGER }),
      ).toBeNull();
      expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    });

    it('names the dialog after the open confirmation', async () => {
      renderPanel({ onUnshare: vi.fn() });
      await openUnshare();
      expect(
        screen.getByRole('dialog', { name: UNSHARE_CONFIRM }),
      ).toBeTruthy();
    });

    it('confirms a removal with the info palette, not the danger one', async () => {
      renderPanel({ onUnshare: vi.fn() });
      await openUnshare();
      expect(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }).className,
      ).toContain('neutral');
    });

    it('confirms a delete with the danger palette', async () => {
      renderPanel({ onDelete: vi.fn() });
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_TRIGGER }),
      );
      expect(
        screen.getByRole('button', { name: DELETE_CONFIRM }).className,
      ).toContain('danger');
    });

    it('lists the confirmation consequences', async () => {
      renderPanel({
        onUnshare: vi.fn(),
        texts: { unshareConfirmConsequences: ['First', 'Second'] },
      });
      await openUnshare();
      expect(screen.getByText('First')).toBeTruthy();
      expect(screen.getByText('Second')).toBeTruthy();
    });

    it('opens the confirmation without calling onUnshare', async () => {
      const onUnshare = vi.fn();
      renderPanel({ onUnshare });
      await openUnshare();
      expect(onUnshare).not.toHaveBeenCalled();
    });

    it('calls onUnshare exactly once when confirmed', async () => {
      const onUnshare = vi.fn().mockResolvedValue(undefined);
      renderPanel({ onUnshare });
      await openUnshare();
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }),
      );
      expect(onUnshare).toHaveBeenCalledOnce();
      expect(onUnshare).toHaveBeenCalledWith(item);
    });

    it('calls onDelete exactly once when the delete confirmation is confirmed', async () => {
      const onDelete = vi.fn().mockResolvedValue(undefined);
      renderPanel({ onDelete });
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_CONFIRM }),
      );
      expect(onDelete).toHaveBeenCalledOnce();
      expect(onDelete).toHaveBeenCalledWith(item);
    });

    it('closes the whole details panel after a successful removal', async () => {
      const onUnshare = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ onUnshare, onClose });
      await openUnshare();
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }),
      );
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('keeps the details panel open when the removal fails', async () => {
      const onUnshare = vi.fn().mockRejectedValue(new Error('network error'));
      const onClose = vi.fn();
      renderPanel({ onUnshare, onClose });
      await openUnshare();
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }),
      );
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('prevents a second confirm call while the first is still pending', async () => {
      let resolveUnshare: () => void = () => undefined;
      const onUnshare = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveUnshare = resolve;
          }),
      );
      renderPanel({ onUnshare });
      await openUnshare();
      const confirmButton = screen.getByRole('button', {
        name: UNSHARE_CONFIRM,
      });
      await userEvent.click(confirmButton);
      expect(confirmButton.hasAttribute('disabled')).toBe(true);

      await act(async () => {
        resolveUnshare();
        await Promise.resolve();
      });
      expect(onUnshare).toHaveBeenCalledOnce();
    });

    it('returns to the details content without calling onUnshare when Cancel is clicked', async () => {
      const onUnshare = vi.fn();
      renderPanel({ onUnshare });
      await openUnshare();
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(onUnshare).not.toHaveBeenCalled();
    });

    it('returns to the details content when the back button is clicked', async () => {
      const onUnshare = vi.fn();
      const onClose = vi.fn();
      renderPanel({ onUnshare, onClose });
      await openUnshare();
      await userEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('keeps the panel open and calls onLogout when the logout confirmation is confirmed', async () => {
      const onLogout = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.ApiKey,
            userStatus: CredentialStatus.SignedIn,
          },
        }),
        onLogout,
        onClose,
      });
      await userEvent.click(
        screen.getByRole('button', { name: LOGOUT_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: LOGOUT_CONFIRM }),
      );
      expect(onLogout).toHaveBeenCalledOnce();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('does not expose the revoke action when onRevokeShare is absent', () => {
      renderPanel();
      expect(screen.queryByRole('button', { name: REVOKE_TRIGGER })).toBeNull();
    });

    it('opens the revoke confirmation without calling onRevokeShare', async () => {
      const onRevokeShare = vi.fn();
      renderPanel({ onRevokeShare });
      await openRevokeShare();
      expect(onRevokeShare).not.toHaveBeenCalled();
      expect(screen.queryByRole('tablist')).toBeNull();
    });

    it('names the dialog after the revoke confirmation and lists its consequences', async () => {
      renderPanel({
        onRevokeShare: vi.fn(),
        texts: {
          revokeShareConfirmConsequences: ['Others lose access', 'Links die'],
        },
      });
      await openRevokeShare();
      expect(screen.getByRole('dialog', { name: REVOKE_CONFIRM })).toBeTruthy();
      expect(screen.getByText('Others lose access')).toBeTruthy();
      expect(screen.getByText('Links die')).toBeTruthy();
    });

    it('confirms a revoke with the danger palette', async () => {
      renderPanel({ onRevokeShare: vi.fn() });
      await openRevokeShare();
      expect(
        screen.getByRole('button', { name: REVOKE_CONFIRM }).className,
      ).toContain('danger');
    });

    it('calls onRevokeShare exactly once and keeps the panel open on success', async () => {
      const onRevokeShare = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ onRevokeShare, onClose });
      await openRevokeShare();
      await userEvent.click(
        screen.getByRole('button', { name: REVOKE_CONFIRM }),
      );
      expect(onRevokeShare).toHaveBeenCalledOnce();
      expect(onRevokeShare).toHaveBeenCalledWith(item);
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('returns to the details content and keeps the panel open when the revoke fails', async () => {
      const onRevokeShare = vi
        .fn()
        .mockRejectedValue(new Error('network error'));
      const onClose = vi.fn();
      renderPanel({ onRevokeShare, onClose });
      await openRevokeShare();
      await userEvent.click(
        screen.getByRole('button', { name: REVOKE_CONFIRM }),
      );
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('prevents a second revoke confirm call while the first is still pending', async () => {
      let resolveRevoke: () => void = () => undefined;
      const onRevokeShare = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveRevoke = resolve;
          }),
      );
      renderPanel({ onRevokeShare });
      await openRevokeShare();
      const confirmButton = screen.getByRole('button', {
        name: REVOKE_CONFIRM,
      });
      await userEvent.click(confirmButton);
      expect(confirmButton.hasAttribute('disabled')).toBe(true);

      await act(async () => {
        resolveRevoke();
        await Promise.resolve();
      });
      expect(onRevokeShare).toHaveBeenCalledOnce();
    });

    it('uses the supplied text overrides for the confirmation', async () => {
      renderPanel({
        onUnshare: vi.fn(),
        texts: {
          unshareLabel: 'Stop sharing',
          unshareConfirmTitle: 'Stop sharing?',
          unshareConfirmMessage: (name) => `Drop ${name}?`,
        },
      });
      await openUnshare();
      expect(screen.getByText('Stop sharing?')).toBeTruthy();
      expect(screen.getByText('Drop GPT-4o?')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeTruthy();
    });

    it('returns to the details content when the item changes', async () => {
      const onUnshare = vi.fn();
      const { rerender } = renderPanel({ onUnshare });
      await openUnshare();
      expect(screen.queryByRole('tablist')).toBeNull();

      rerender(
        <DetailsPanel
          item={{ ...item, id: '2' }}
          isOpen
          onClose={vi.fn()}
          onUnshare={onUnshare}
        />,
      );
      expect(screen.getByRole('tablist')).toBeTruthy();
    });
  });
});
