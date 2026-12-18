import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import type { ConversationSelectionAction } from '@epam/ai-dial-conversation-panel';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useConversations } from '../../../context/ConversationsContext';
import { useUiFeature } from '../../../hooks/useUiFeature';
import ConversationPanelView from '../ConversationPanelView';
import {
  baseContextValue,
  defaultProps,
  mockDeleteConversations,
  mockExportSelected,
  mockShowNotification,
  openDropdown,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';
import { mockNavigate } from './conversation-panel-view-mocks';

/* The section is replaced by a stub that exposes the select-mode props the view hands it. */
const sectionProps = vi.hoisted(() => ({
  current: undefined as Record<string, unknown> | undefined,
}));

vi.mock('@epam/ai-dial-conversation-panel', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-conversation-panel')>();
  return {
    ...actual,
    ConversationListSection: (props: Record<string, unknown>) => {
      sectionProps.current = props;
      return (
        <section aria-label="conversation panel">
          {props.headerActions as ReactNode}
        </section>
      );
    },
  };
});

vi.mock('../../../hooks/catalog/useResolveCatalogIconUrl', async () =>
  (
    await import('./conversation-panel-view-mocks')
  ).mockUseResolveCatalogIconUrl(),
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

const SELECT_LABEL = 'buttons.select';
const DELETE_LABEL = 'buttons.delete';

const item = (id: string, title: string) => ({ id, title });
const getActions = (): ConversationSelectionAction[] =>
  sectionProps.current?.selectionActions as ConversationSelectionAction[];
const getAction = (key: string) => {
  const action = getActions().find((candidate) => candidate.key === key);
  if (!action) throw new Error(`No ${key} action`);
  return action;
};

describe('ConversationPanelView — select mode', () => {
  beforeEach(setupConversationPanelView);

  describe('the header menu entry', () => {
    it('offers Select first in the panel menu', () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();

      const items = screen
        .getAllByRole('button')
        .map((button) => button.textContent);
      const labels = items.filter(
        (text) =>
          text?.startsWith('buttons.') || text?.startsWith('conversation'),
      );
      expect(labels[0]).toBe(SELECT_LABEL);
    });

    it('turns select mode on when Select is chosen', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(sectionProps.current?.isSelectionMode).toBe(false);

      openDropdown();
      fireEvent.click(screen.getByRole('button', { name: SELECT_LABEL }));

      expect(sectionProps.current?.isSelectionMode).toBe(true);
    });

    it('disables Select while the conversations load', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        isLoading: true,
      } as never);
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();

      expect(
        (
          screen.getByRole('button', {
            name: SELECT_LABEL,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    it('disables Select when there is nothing to select', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [],
      } as never);
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();

      expect(
        (
          screen.getByRole('button', {
            name: SELECT_LABEL,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });
  });

  describe('the row menu entry', () => {
    const rowItem = { id: 'conv1', title: 'Chat 1' };
    const getRowSelect = (panelItem: { id: string; title: string }) =>
      (
        sectionProps.current?.getActions as (item: unknown) => Array<{
          key: string;
          label: string;
          disabled?: boolean;
          onClick?: () => void;
        }>
      )(panelItem).find(({ key }) => key === 'select');

    it('offers Select on an owned row, above Delete', () => {
      render(<ConversationPanelView {...defaultProps} />);

      const keys = (
        sectionProps.current?.getActions as (
          item: unknown,
        ) => Array<{ key: string }>
      )(rowItem).map(({ key }) => key);
      expect(keys.indexOf('select')).toBeGreaterThan(-1);
      expect(keys.indexOf('select')).toBe(keys.indexOf('delete') - 1);
      expect(getRowSelect(rowItem)?.label).toBe(SELECT_LABEL);
    });

    it('offers Select on a read-only row too', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        conversations: [
          { ...baseContextValue.conversations[0], sharedWithMe: true },
        ],
      } as never);
      render(<ConversationPanelView {...defaultProps} />);

      expect(getRowSelect(rowItem)).toBeTruthy();
    });

    it('turns select mode on with that row picked', () => {
      render(<ConversationPanelView {...defaultProps} />);

      act(() => getRowSelect(rowItem)?.onClick?.());

      expect(sectionProps.current?.isSelectionMode).toBe(true);
      expect(sectionProps.current?.initialSelectedIds).toEqual(['conv1']);
    });

    it('starts the header entry with nothing picked, after a row entry', () => {
      render(<ConversationPanelView {...defaultProps} />);
      act(() => getRowSelect(rowItem)?.onClick?.());
      act(() =>
        (
          sectionProps.current?.onSelectionModeChange as (isOn: boolean) => void
        )(false),
      );

      openDropdown();
      fireEvent.click(screen.getByRole('button', { name: SELECT_LABEL }));

      expect(sectionProps.current?.isSelectionMode).toBe(true);
      expect(sectionProps.current?.initialSelectedIds).toBeUndefined();
    });

    it('disables Select while the list loads', () => {
      vi.mocked(useConversations).mockReturnValue({
        ...baseContextValue,
        isLoading: true,
      } as never);
      render(<ConversationPanelView {...defaultProps} />);

      expect(getRowSelect(rowItem)?.disabled).toBe(true);
    });

    it('offers no Select on a row the section does not list', () => {
      render(<ConversationPanelView {...defaultProps} />);

      expect(
        getRowSelect({ id: 'nested-chat', title: 'Nested' }),
      ).toBeUndefined();
    });

    it('applies the ids a long-press reports', () => {
      render(<ConversationPanelView {...defaultProps} />);

      act(() =>
        (
          sectionProps.current?.onSelectionModeChange as (
            isOn: boolean,
            ids?: string[],
          ) => void
        )(true, ['conv1']),
      );

      expect(sectionProps.current?.isSelectionMode).toBe(true);
      expect(sectionProps.current?.initialSelectedIds).toEqual(['conv1']);
    });
  });

  describe('what the section receives', () => {
    it('gets Export and Delete as its actions, in that order', () => {
      render(<ConversationPanelView {...defaultProps} />);

      expect(getActions().map(({ key }) => key)).toEqual(['export', 'delete']);
    });

    it('gets no Export action when conversation export is hidden', () => {
      vi.mocked(useUiFeature).mockImplementation((feature) =>
        feature !== OverlayFeature.HideConversationImport &&
        feature !== OverlayFeature.HideConversationExport
          ? true
          : feature === OverlayFeature.HideConversationExport,
      );
      render(<ConversationPanelView {...defaultProps} />);

      expect(getActions().map(({ key }) => key)).toEqual(['delete']);
    });

    it('fills the select-mode labels from translation keys', () => {
      render(<ConversationPanelView {...defaultProps} />);

      const labels = sectionProps.current?.labels as Record<string, unknown>;
      expect(labels.selectAllLabel).toBe(
        'conversationPanel.selection.selectAll',
      );
      expect(labels.exitSelectionLabel).toBe(
        'conversationPanel.selection.exit',
      );
      expect(labels.selectionActionsLabel).toBe(
        'conversationPanel.selection.actionsLabel',
      );
      expect(labels.moreSelectionActionsLabel).toBe('buttons.moreActions');
      expect(labels.selectionActionUnavailableLabel).toBe(
        'conversationPanel.selection.unavailable',
      );
      expect(
        (labels.selectedCountLabel as (count: number) => string)(3),
      ).toContain('conversationPanel.selection.selectedCount');
    });

    it('hands the section the same action list on a render that changes nothing', () => {
      const { rerender } = render(<ConversationPanelView {...defaultProps} />);
      const first = sectionProps.current?.selectionActions;

      rerender(<ConversationPanelView {...defaultProps} />);

      expect(sectionProps.current?.selectionActions).toBe(first);
    });
  });

  describe('Export', () => {
    it('starts one export job for the picked conversations and leaves select mode', () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();
      fireEvent.click(screen.getByRole('button', { name: SELECT_LABEL }));

      act(() => {
        getAction('export').onAction(
          [item('conv1', 'Chat 1')],
          [item('conv1', 'Chat 1')],
        );
      });

      expect(mockExportSelected).toHaveBeenCalledWith([
        { id: 'conv1', title: 'Chat 1' },
      ]);
      expect(sectionProps.current?.isSelectionMode).toBe(false);
    });
  });

  describe('Delete', () => {
    const startDelete = () => {
      render(<ConversationPanelView {...defaultProps} />);
      openDropdown();
      fireEvent.click(screen.getByRole('button', { name: SELECT_LABEL }));
      act(() => {
        getAction('delete').onAction(
          [item('conv1', 'Chat 1')],
          [item('conv1', 'Chat 1'), item('conv2', 'Shared chat')],
        );
      });
    };

    it('asks for confirmation before deleting anything', () => {
      startDelete();

      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(
        screen.getByText('conversationPanel.selection.deleteConfirmTitle'),
      ).toBeTruthy();
      expect(mockDeleteConversations).not.toHaveBeenCalled();
    });

    it('deletes the confirmed conversations, reports it and leaves select mode', async () => {
      mockDeleteConversations.mockResolvedValue({
        requested: 1,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [],
      });
      startDelete();

      fireEvent.click(screen.getByRole('button', { name: DELETE_LABEL }));

      await waitFor(() =>
        expect(mockDeleteConversations).toHaveBeenCalledWith(['conv1']),
      );
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'conversationPanel.selection.deleteSuccess',
        }),
      );
      expect(sectionProps.current?.isSelectionMode).toBe(false);
    });

    it('goes to the root when the open conversation is deleted', async () => {
      mockDeleteConversations.mockResolvedValue({
        requested: 1,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [],
      });
      startDelete();

      fireEvent.click(screen.getByRole('button', { name: DELETE_LABEL }));

      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/'));
    });

    it('keeps the dialog and the mode when every deletion fails', async () => {
      mockDeleteConversations.mockResolvedValue({
        requested: 1,
        deleted: 0,
        alreadyAbsent: 0,
        failed: [{ id: 'conv1', code: 'UPSTREAM_ERROR' }],
      });
      startDelete();

      fireEvent.click(screen.getByRole('button', { name: DELETE_LABEL }));

      expect(
        await screen.findByText('conversationPanel.selection.deleteError'),
      ).toBeTruthy();
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(sectionProps.current?.isSelectionMode).toBe(true);
    });
  });
});
