import {
  ConversationDeletionFailureDtoCodeEnum,
  type ConversationDeletionResultDto,
} from '@epam/ai-dial-chat-api-client';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useConversations } from '../../../context/ConversationsContext';
import { useUiFeature } from '../../../hooks/useUiFeature';
import ConversationPanelView from '../ConversationPanelView';
import {
  PANEL_ACTIONS_LABEL,
  DELETE_ALL_LABEL,
  CONFIRM_TITLE,
  CONFIRM_BUTTON,
  CANCEL_BUTTON,
  DELETE_ALL_ERROR,
  PARTIAL_ERROR,
  mockDeleteAllConversations,
  mockShowNotification,
  mockExportAll,
  mockImportConversations,
  EXPORT_ALL_LABEL,
  IMPORT_LABEL,
  getImportFileInput,
  baseContextValue,
  defaultProps,
  openDropdown,
  openDeleteAllPopup,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';
import { mockNavigate, mockUseIsMobile } from './conversation-panel-view-mocks';

vi.mock('../../../hooks/catalog/useResolveCatalogIconUrl', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockUseResolveCatalogIconUrl(),
);
vi.mock('@epam/ai-dial-conversation-panel', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockConversationPanel(
    importOriginal,
  ),
);
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./conversation-panel-view-mocks')).mockTablerIcons(),
);
vi.mock('react-i18next', async () =>
  (await import('./conversation-panel-view-mocks')).mockReactI18next(),
);
vi.mock('react-router', async () =>
  (await import('./conversation-panel-view-mocks')).mockReactRouter(),
);
vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
vi.mock('../../../context/ConversationsContext');
vi.mock('../../../context/NotificationContext');
vi.mock('../../../server-api/share.api');
vi.mock('../../../server-api/conversation-publish.api', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockConversationPublishApi(),
);
vi.mock('../../../hooks/projects/usePinnedProjectsPanel', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockUsePinnedProjectsPanel(),
);
vi.mock(
  '../../PinnedProjectActionOverlays/PinnedProjectActionOverlays',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockPinnedProjectActionOverlays(),
);
vi.mock('../../../server-api/api-client', async () =>
  (await import('./conversation-panel-view-mocks')).mockApiClient(),
);
vi.mock('../../../context/DeploymentsContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockDeploymentsContext(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockChatShared(
    importOriginal,
  ),
);
vi.mock('../../../hooks/useUiFeature');
vi.mock('../../../constants/routes', async () =>
  (await import('./conversation-panel-view-mocks')).mockRoutes(),
);
vi.mock('../../../utils/icon-path', async () =>
  (await import('./conversation-panel-view-mocks')).mockIconPath(),
);
vi.mock(
  '../../PublishConversationPanelContainer/load-publish-conversation-panel',
  async (importOriginal) =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockLoadPublishConversationPanel(importOriginal),
);
vi.mock(
  '../../PublishConversationPanelContainer/PublishConversationPanelContainer',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockPublishConversationPanelContainer(),
);
vi.mock(
  '@epam/ai-dial-chat-hooks/conversation-transfer',
  async (importOriginal) =>
    (await import('./conversation-panel-view-mocks')).mockConversationTransfer(
      importOriginal,
    ),
);
vi.mock('../../../context/auth/UserContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockUserContext(),
);
vi.mock('../../../context/OrgUnitsContext', async () =>
  (await import('./conversation-panel-view-mocks')).mockOrgUnitsContext(),
);
vi.mock('../get-conversation-source', async () =>
  (await import('./conversation-panel-view-mocks')).mockGetConversationSource(),
);
vi.mock(
  '../../ShareConversationPopoverContainer/ShareConversationPopoverContainer',
  async () =>
    (
      await import('./conversation-panel-view-mocks')
    ).mockShareConversationPopoverContainer(),
);

describe('ConversationPanelView', () => {
  beforeEach(setupConversationPanelView);

  describe('ConversationPanelView — delete-all header action', () => {
    it('renders the overflow trigger with the accessible label', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(
        screen.getByRole('button', { name: PANEL_ACTIONS_LABEL }),
      ).toBeTruthy();
    });

    it('dropdown contains Export all conversations and Delete all conversations', () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();
      expect(
        screen.getAllByRole('button', { name: DELETE_ALL_LABEL }),
      ).toHaveLength(1);
      expect(
        screen.getAllByRole('button', { name: EXPORT_ALL_LABEL }),
      ).toHaveLength(1);
    });

    it('clicking Export all conversations starts export-all without a modal', () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();
      fireEvent.click(screen.getByRole('button', { name: EXPORT_ALL_LABEL }));

      expect(mockExportAll).toHaveBeenCalledOnce();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('clicking the item opens the confirmation popup without calling the API', () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(screen.getByText(CONFIRM_TITLE)).toBeTruthy();
      expect(mockDeleteAllConversations).not.toHaveBeenCalled();
    });

    it('cancelling the popup closes it without calling the API', async () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CANCEL_BUTTON }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockDeleteAllConversations).not.toHaveBeenCalled();
    });

    it('complete success: closes popup and navigates to root when activeConversationId is set', async () => {
      mockDeleteAllConversations.mockResolvedValueOnce({
        requested: 1,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [],
      });

      /*
       * Use empty conversations list to guard against stale-closure regression:
       * navigation must not depend on finding the active conversation in the list.
       */
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockNavigate).toHaveBeenCalledWith('/');
    });

    it('complete success with no active conversation: does not navigate', async () => {
      mockDeleteAllConversations.mockResolvedValueOnce({
        requested: 1,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [],
      });

      render(
        <ConversationPanelView
          {...defaultProps}
          activeConversationId={undefined}
        />,
      );
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('total failure: popup stays open with inline error; navigate not called', async () => {
      mockDeleteAllConversations.mockResolvedValueOnce({
        requested: 1,
        deleted: 0,
        alreadyAbsent: 0,
        failed: [
          {
            id: 'conv1',
            code: ConversationDeletionFailureDtoCodeEnum.UpstreamError,
          },
        ],
      });

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(screen.getByText(DELETE_ALL_ERROR)).toBeTruthy();
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('partial failure: popup closes, global notification shown, navigate called', async () => {
      mockDeleteAllConversations.mockResolvedValueOnce({
        requested: 2,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [
          {
            id: 'conv1',
            code: ConversationDeletionFailureDtoCodeEnum.UpstreamError,
          },
        ],
      });

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: 'error',
        message: PARTIAL_ERROR,
      });
      expect(mockShowNotification).not.toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'success' }),
      );
      expect(mockNavigate).toHaveBeenCalledWith('/');
    });

    it('thrown error: popup stays open with inline error', async () => {
      mockDeleteAllConversations.mockRejectedValueOnce(
        new Error('Network failure'),
      );

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        expect(screen.getByRole('dialog')).toBeTruthy();
        expect(screen.getByText(DELETE_ALL_ERROR)).toBeTruthy();
      });
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('confirm button is disabled during in-flight request', async () => {
      let resolveDelete:
        ((result: ConversationDeletionResultDto) => void) | undefined;
      const pendingPromise = new Promise<ConversationDeletionResultDto>(
        (resolve) => {
          resolveDelete = resolve;
        },
      );
      mockDeleteAllConversations.mockReturnValueOnce(pendingPromise);

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        const btn = screen.getByRole('button', { name: CONFIRM_BUTTON });
        expect(btn.hasAttribute('disabled')).toBe(true);
      });

      await act(async () => {
        resolveDelete?.({
          requested: 1,
          deleted: 1,
          alreadyAbsent: 0,
          failed: [],
        });
      });
    });

    it('shows a success notification for complete success', async () => {
      mockDeleteAllConversations.mockResolvedValueOnce({
        requested: 1,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [],
      });

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: 'success',
        title: 'conversationPanel.deleteAll.deleteAllSuccessTitle',
        message: 'conversationPanel.deleteAll.deleteAllSuccess',
      });
    });

    it('cancel is a no-op while deletion is in progress', async () => {
      let resolveDelete:
        ((result: ConversationDeletionResultDto) => void) | undefined;
      const pendingPromise = new Promise<ConversationDeletionResultDto>(
        (resolve) => {
          resolveDelete = resolve;
        },
      );
      mockDeleteAllConversations.mockReturnValueOnce(pendingPromise);

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        const btn = screen.getByRole('button', { name: CONFIRM_BUTTON });
        expect(btn.hasAttribute('disabled')).toBe(true);
      });

      fireEvent.click(screen.getByRole('button', { name: CANCEL_BUTTON }));
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(mockDeleteAllConversations).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveDelete?.({
          requested: 1,
          deleted: 1,
          alreadyAbsent: 0,
          failed: [],
        });
      });
    });

    it('complete success: navigates to root even when conversations list is empty at callback time', async () => {
      mockDeleteAllConversations.mockResolvedValueOnce({
        requested: 0,
        deleted: 0,
        alreadyAbsent: 0,
        failed: [],
      });

      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [],
      } as any); // eslint-disable-line @typescript-eslint/no-explicit-any

      render(<ConversationPanelView {...defaultProps} />);
      openDeleteAllPopup();
      fireEvent.click(screen.getByRole('button', { name: CONFIRM_BUTTON }));

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      expect(mockNavigate).toHaveBeenCalledWith('/');
    });
  });

  describe('ConversationPanelView — import header action', () => {
    it('dropdown contains an Import item positioned after Export all', () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();
      expect(
        screen.getAllByRole('button', { name: IMPORT_LABEL }),
      ).toHaveLength(1);
    });

    it('hides Import but keeps Export all when hide-conversation-import is on', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) => feature !== OverlayFeature.HideConversationExport,
      );
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();
      expect(screen.queryByRole('button', { name: IMPORT_LABEL })).toBeNull();
      expect(
        screen.getAllByRole('button', { name: EXPORT_ALL_LABEL }),
      ).toHaveLength(1);
    });

    it('clicking Import triggers the hidden file input', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const fileInput = getImportFileInput();
      const clickSpy = vi.spyOn(fileInput, 'click');

      openDropdown();
      fireEvent.click(screen.getByRole('button', { name: IMPORT_LABEL }));

      expect(clickSpy).toHaveBeenCalledOnce();
    });

    it('accepts .json, .dial, and .zip files', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const fileInput = getImportFileInput();
      expect(fileInput.accept).toBe(
        '.json,.dial,.zip,application/json,application/zip',
      );
    });

    it('leaves the import picker unfiltered on mobile', () => {
      mockUseIsMobile.mockReturnValue(true);
      render(<ConversationPanelView {...defaultProps} />);
      const fileInput = getImportFileInput();
      expect(fileInput.hasAttribute('accept')).toBe(false);
    });

    it('selecting a file calls importConversations with that file', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const fileInput = getImportFileInput();
      const file = new File(['{}'], 'export.json', {
        type: 'application/json',
      });

      fireEvent.change(fileInput, { target: { files: [file] } });

      expect(mockImportConversations).toHaveBeenCalledWith(file);
    });

    it('resets the file input value after selection so the same file can be re-picked', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const fileInput = getImportFileInput();
      const file = new File(['{}'], 'export.json');

      fireEvent.change(fileInput, { target: { files: [file] } });

      expect(fileInput.value).toBe('');
    });
  });
});
