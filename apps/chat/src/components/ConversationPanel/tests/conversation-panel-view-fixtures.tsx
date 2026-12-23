import type { ConversationDeletionResultDto } from '@epam/ai-dial-chat-api-client';
import {
  useConversationExport,
  useConversationImport,
} from '@epam/ai-dial-chat-hooks/conversation-transfer';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { fireEvent, screen } from '@testing-library/react';
import { vi, type Mock } from 'vitest';
import { useConversations } from '../../../context/ConversationsContext';
import { useNotification } from '../../../context/NotificationContext';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { useUiFeature } from '../../../hooks/useUiFeature';
import { mockUseIsMobile } from './conversation-panel-view-mocks';

/*
 * Shared constants, spies, context values and setup for the
 * `ConversationPanelView.*.spec.tsx` files. Imported after the specs' hoisted
 * `vi.mock` calls, so the app modules it reads are the mocked ones.
 */

export const PANEL_ACTIONS_LABEL = 'conversationPanel.panelActionsLabel';
export const DELETE_ALL_LABEL =
  'conversationPanel.deleteAll.deleteAllChatsLabel';
export const CONFIRM_TITLE =
  'conversationPanel.deleteAll.deleteAllConfirmTitle';
export const CONFIRM_BUTTON = 'buttons.deleteAll';
export const CANCEL_BUTTON = 'buttons.cancel';
export const DELETE_ALL_ERROR = 'conversationPanel.deleteAll.deleteAllError';
export const PARTIAL_ERROR =
  'conversationPanel.deleteAll.deleteAllPartialError';

export const DELETE_CONFIRM_BUTTON = 'buttons.delete';
export const SHARE_LABEL = 'buttons.share';
export const PUBLISH_LABEL = 'buttons.publish';
export const UNPUBLISH_LABEL = 'buttons.unpublish';

export const UNSHARE_BUTTON = 'buttons.removeFromMyList';
export const UNSHARE_CONFIRM_TITLE =
  'conversationPanel.unshare.unshareConfirmTitle';
export const UNSHARE_ERROR = 'conversationPanel.unshare.unshareError';

export const REVOKE_BUTTON = 'buttons.revokeAccess';
export const REVOKE_BUTTON_WITH_COUNT = 'buttons.revokeAccessWithCount';
export const REVOKE_CONFIRM_TITLE =
  'conversationPanel.revoke.revokeConfirmTitle';
export const REVOKE_ERROR = 'conversationPanel.revoke.revokeError';

export const mockDeleteAllConversations =
  vi.fn<() => Promise<ConversationDeletionResultDto>>();
export const mockShowNotification = vi.fn() as Mock;
export const mockCancelJob = vi.fn() as Mock;
export const mockCancelImportJob = vi.fn() as Mock;
export const mockExportSingle = (vi.fn() as Mock).mockResolvedValue(undefined);
export const mockExportAll = (vi.fn() as Mock).mockResolvedValue(undefined);
export const mockDismissJob = vi.fn() as Mock;
export const mockRetryJob = vi.fn() as Mock;
export const mockImportConversations = (vi.fn() as Mock).mockResolvedValue(
  undefined,
);
export const mockDismissImportJob = vi.fn() as Mock;
export const mockRetryImportJob = vi.fn() as Mock;
export const mockGenerateConversationTitle = (
  vi.fn() as Mock
).mockResolvedValue('AI title');

export const EXPORT_LABEL = 'conversationExport.exportLabel';
export const EXPORT_ALL_LABEL = 'conversationExport.exportAllLabel';
export const IMPORT_LABEL = 'conversationImport.importLabel';

/*
 * The import file input is `aria-hidden` and `sr-only` by design (it is only
 * ever triggered programmatically via the Import button), so it has no
 * accessible role, label, or text a Testing Library query could target.
 */
export const getImportFileInput = () =>
  document.querySelector('input[type="file"]') as HTMLInputElement;

/*
 * A transfer queue panel is a polite live region; the kit Spinner on each
 * in-progress row carries its own bare `role="status"`, so the queues have to
 * be told apart by `aria-live`.
 */
export const getQueuePanels = () =>
  screen
    .getAllByRole('status')
    .filter((element) => element.getAttribute('aria-live') === 'polite');

export const baseContextValue = {
  conversations: [
    {
      id: 'conv1',
      title: 'Chat 1',
      isPinned: false,
      updatedAt: 0,
      sharedWithMe: false,
      publishedWithMe: false,
    },
  ],
  isLoading: false,
  error: null,
  pinConversation: vi.fn() as Mock,
  markConversationViewed: vi.fn() as Mock,
  deleteConversation: vi.fn() as Mock,
  renameConversation: vi.fn() as Mock,
  generateConversationTitle: mockGenerateConversationTitle,
  duplicateConversation: vi.fn() as Mock,
  refreshConversations: vi.fn() as Mock,
  deleteAllConversations: mockDeleteAllConversations,
  setVisibleConversationIds: vi.fn() as Mock,
};

export const defaultProps = {
  activeConversationId: 'conv1',
  onSelectConversation: vi.fn() as Mock,
  onOpenRoute: vi.fn() as Mock,
};

export const openDropdown = () => {
  fireEvent.click(screen.getByRole('button', { name: PANEL_ACTIONS_LABEL }));
};

export const openDeleteAllPopup = () => {
  openDropdown();
  fireEvent.click(screen.getByRole('button', { name: DELETE_ALL_LABEL }));
};

/* The per-test setup every `ConversationPanelView` describe runs first. */
export const setupConversationPanelView = (): void => {
  vi.clearAllMocks();
  mockUseIsMobile.mockReturnValue(false);
  vi.mocked(useUiFeature).mockImplementation(
    (feature) =>
      feature !== OverlayFeature.HideConversationExport &&
      feature !== OverlayFeature.HideConversationImport,
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(useConversations).mockReturnValue(baseContextValue as any);
  vi.mocked(useNotification).mockReturnValue(
    createNotificationContextValue(mockShowNotification),
  );
  vi.mocked(useConversationExport).mockReturnValue({
    jobs: [],
    exportSingle: mockExportSingle,
    exportAll: mockExportAll,
    cancelJob: mockCancelJob,
    dismissJob: mockDismissJob,
    retryJob: mockRetryJob,
    dismissAll: vi.fn() as Mock,
  });
  vi.mocked(useConversationImport).mockReturnValue({
    jobs: [],
    importConversations: mockImportConversations,
    cancelJob: mockCancelImportJob,
    dismissJob: mockDismissImportJob,
    retryJob: mockRetryImportJob,
    dismissAll: vi.fn() as Mock,
  });
};
