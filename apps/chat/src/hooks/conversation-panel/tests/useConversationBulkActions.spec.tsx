import type {
  ConversationDeletionResultDto,
  ConversationListItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  ConversationSelectionActionVariant,
  type ConversationItem,
  type ConversationSelectionAction,
} from '@epam/ai-dial-conversation-panel';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '../../../types/routes';
import { useConversationBulkActions } from '../useConversationBulkActions';

const mocks = vi.hoisted(() => ({
  deleteConversations: vi.fn(),
  showSuccessNotification: vi.fn(),
  showErrorNotification: vi.fn(),
  navigate: vi.fn(),
}));

/* One stable `t`, like react-i18next's own: the hook memoizes on it. Echoes the key and the count. */
const t = (key: string, options?: { count?: number }) =>
  options?.count == null ? key : `${key}:${options.count}`;
const deleteLabels = {};

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('react-router', () => ({ useNavigate: () => mocks.navigate }));
vi.mock('../../../context/ConversationsContext', () => ({
  useConversations: () => ({ deleteConversations: mocks.deleteConversations }),
}));
vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => ({
    showSuccessNotification: mocks.showSuccessNotification,
    showErrorNotification: mocks.showErrorNotification,
  }),
}));
vi.mock('../../useDeleteConfirmationLabels', () => ({
  useDeleteConfirmationLabels: () => deleteLabels,
}));

const rawItems: Record<string, Partial<ConversationListItemDto>> = {
  owned1: { id: 'conversations/b/owned1' },
  owned2: { id: 'conversations/b/owned2' },
  shared: { id: 'conversations/b/shared', sharedWithMe: true },
  published: { id: 'conversations/b/published', publishedWithMe: true },
  readonly: { id: 'conversations/b/readonly', isReadonly: true },
  /* A name that literally contains `%2F`: the listed id encodes the percent sign. */
  escaped: { id: 'conversations/b/a%252Fb' },
};

const panelItem = (id: string): ConversationItem => ({
  id,
  title: `Chat ${id}`,
});

const toContextId = (panelId: string) => rawItems[panelId]?.id;
const getRawItem = (panelId: string) =>
  rawItems[panelId] as ConversationListItemDto | undefined;

const okResult = (ids: string[]): ConversationDeletionResultDto => ({
  requested: ids.length,
  deleted: ids.length,
  alreadyAbsent: 0,
  failed: [],
});

const setup = (
  overrides?: Partial<Parameters<typeof useConversationBulkActions>[0]>,
) => {
  const exportSelected = vi.fn().mockResolvedValue(undefined);
  const view = renderHook(() =>
    useConversationBulkActions({
      panelActiveConversationId: undefined,
      toContextId,
      getRawItem,
      isConversationExportHidden: false,
      exportSelected,
      ...overrides,
    }),
  );
  return { ...view, exportSelected };
};

const actionOf = (
  actions: ConversationSelectionAction[],
  key: string,
): ConversationSelectionAction => {
  const action = actions.find((candidate) => candidate.key === key);
  if (!action) throw new Error(`No ${key} action`);
  return action;
};

describe('useConversationBulkActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteConversations.mockImplementation(async (ids: string[]) =>
      okResult(ids),
    );
  });

  describe('actions', () => {
    it('offers Export and then Delete by default', () => {
      const { result } = setup();

      expect(result.current.selectionActions.map(({ key }) => key)).toEqual([
        'export',
        'delete',
      ]);
      expect(result.current.selectionActions.map(({ label }) => label)).toEqual(
        ['conversationExport.exportLabel', 'buttons.delete'],
      );
    });

    it('styles Delete as the danger action', () => {
      const { result } = setup();

      expect(actionOf(result.current.selectionActions, 'delete').variant).toBe(
        ConversationSelectionActionVariant.Danger,
      );
    });

    it('drops Export when conversation export is hidden', () => {
      const { result } = setup({ isConversationExportHidden: true });

      expect(result.current.selectionActions.map(({ key }) => key)).toEqual([
        'delete',
      ]);
    });

    it('keeps the same action list across renders that change nothing it reads', () => {
      const { result, rerender } = setup();
      const first = result.current.selectionActions;

      rerender();

      expect(result.current.selectionActions).toBe(first);
    });

    it('applies Delete only to conversations the user owns', () => {
      const { result } = setup();
      const { isApplicable } = actionOf(
        result.current.selectionActions,
        'delete',
      );

      expect(isApplicable?.(panelItem('owned1'))).toBe(true);
      expect(isApplicable?.(panelItem('shared'))).toBe(false);
      expect(isApplicable?.(panelItem('published'))).toBe(false);
      expect(isApplicable?.(panelItem('readonly'))).toBe(false);
      expect(isApplicable?.(panelItem('unknown'))).toBe(false);
    });

    it('applies Export to every row', () => {
      const { result } = setup();

      expect(
        actionOf(result.current.selectionActions, 'export').isApplicable,
      ).toBeUndefined();
    });
  });

  describe('select mode', () => {
    it('starts off, turns on and turns off through the handlers', () => {
      const { result } = setup();
      expect(result.current.isSelectionMode).toBe(false);

      act(() => result.current.enterSelectionMode());
      expect(result.current.isSelectionMode).toBe(true);

      act(() => result.current.handleSelectionModeChange(false));
      expect(result.current.isSelectionMode).toBe(false);
    });

    it('enters with the row the menu picked', () => {
      const { result } = setup();

      act(() => result.current.enterSelectionMode('b'));

      expect(result.current.isSelectionMode).toBe(true);
      expect(result.current.initialSelectedIds).toEqual(['b']);
    });

    it('enters with nothing picked when called as a click handler', () => {
      const { result } = setup();

      act(() =>
        (result.current.enterSelectionMode as (event: unknown) => void)({
          type: 'click',
        }),
      );

      expect(result.current.isSelectionMode).toBe(true);
      expect(result.current.initialSelectedIds).toBeUndefined();
    });

    it('drops the pre-picked ids when the mode is left', () => {
      const { result } = setup();
      act(() => result.current.enterSelectionMode('b'));

      act(() => result.current.handleSelectionModeChange(false));

      expect(result.current.isSelectionMode).toBe(false);
      expect(result.current.initialSelectedIds).toBeUndefined();
    });

    it('enters with the row a long-press reported', () => {
      const { result } = setup();

      act(() => result.current.handleSelectionModeChange(true, ['b']));

      expect(result.current.isSelectionMode).toBe(true);
      expect(result.current.initialSelectedIds).toEqual(['b']);
    });

    it('starts the next header entry with nothing picked', () => {
      const { result } = setup();
      act(() => result.current.enterSelectionMode('b'));
      act(() => result.current.handleSelectionModeChange(false));

      act(() => result.current.enterSelectionMode());

      expect(result.current.initialSelectedIds).toBeUndefined();
    });
  });

  describe('export', () => {
    it('exports the selected conversations by context id and title, then leaves the mode', () => {
      const { result, exportSelected } = setup();
      act(() => result.current.enterSelectionMode());

      act(() =>
        actionOf(result.current.selectionActions, 'export').onAction(
          [panelItem('owned1'), panelItem('shared')],
          [panelItem('owned1'), panelItem('shared')],
        ),
      );

      expect(exportSelected).toHaveBeenCalledWith([
        { id: 'conversations/b/owned1', title: 'Chat owned1' },
        { id: 'conversations/b/shared', title: 'Chat shared' },
      ]);
      expect(result.current.isSelectionMode).toBe(false);
    });

    it('leaves out a row that has no context id', () => {
      const { result, exportSelected } = setup();

      act(() =>
        actionOf(result.current.selectionActions, 'export').onAction(
          [panelItem('owned1'), panelItem('gone')],
          [panelItem('owned1'), panelItem('gone')],
        ),
      );

      expect(exportSelected).toHaveBeenCalledWith([
        { id: 'conversations/b/owned1', title: 'Chat owned1' },
      ]);
    });
  });

  describe('delete', () => {
    const openDeleteDialog = (
      view: ReturnType<typeof setup>,
      applicable: string[],
      selected: string[] = applicable,
    ) =>
      act(() =>
        actionOf(view.result.current.selectionActions, 'delete').onAction(
          applicable.map(panelItem),
          selected.map(panelItem),
        ),
      );

    it('opens the confirmation with the count, the names and no skipped note', () => {
      const view = setup();

      openDeleteDialog(view, ['owned1', 'owned2']);

      const { bulkDelete } = view.result.current;
      expect(bulkDelete.isOpen).toBe(true);
      expect(bulkDelete.title).toBe(
        'conversationPanel.selection.deleteConfirmTitle:2',
      );
      expect(bulkDelete.names).toEqual(['Chat owned1', 'Chat owned2']);
      expect(bulkDelete.consequences).toEqual([]);
    });

    it('says how many selected conversations will be kept', () => {
      const view = setup();

      openDeleteDialog(view, ['owned1'], ['owned1', 'shared', 'published']);

      expect(view.result.current.bulkDelete.consequences).toEqual([
        'conversationPanel.selection.deleteSkipped:2',
      ]);
    });

    it('does not call the API before the user confirms', () => {
      const view = setup();

      openDeleteDialog(view, ['owned1']);

      expect(mocks.deleteConversations).not.toHaveBeenCalled();
    });

    it('closes the dialog on cancel without deleting', () => {
      const view = setup();
      openDeleteDialog(view, ['owned1']);

      act(() => view.result.current.bulkDelete.onClose());

      expect(view.result.current.bulkDelete.isOpen).toBe(false);
      expect(mocks.deleteConversations).not.toHaveBeenCalled();
    });

    it('deletes the applicable conversations, reports it and leaves the mode on success', async () => {
      const view = setup();
      act(() => view.result.current.enterSelectionMode());
      openDeleteDialog(view, ['owned1', 'owned2']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(mocks.deleteConversations).toHaveBeenCalledWith([
        'conversations/b/owned1',
        'conversations/b/owned2',
      ]);
      expect(mocks.showSuccessNotification).toHaveBeenCalledWith({
        title: 'conversationPanel.selection.deleteSuccessTitle',
        message: 'conversationPanel.selection.deleteSuccess:2',
      });
      expect(view.result.current.bulkDelete.isOpen).toBe(false);
      expect(view.result.current.isSelectionMode).toBe(false);
    });

    it('counts a conversation that was already gone as deleted', async () => {
      mocks.deleteConversations.mockResolvedValue({
        requested: 2,
        deleted: 1,
        alreadyAbsent: 1,
        failed: [],
      });
      const view = setup();
      openDeleteDialog(view, ['owned1', 'owned2']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(mocks.showSuccessNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'conversationPanel.selection.deleteSuccess:2',
        }),
      );
    });

    it('goes to the root when the open conversation was deleted', async () => {
      const view = setup({ panelActiveConversationId: 'b/owned2' });
      openDeleteDialog(view, ['owned1', 'owned2']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(mocks.navigate).toHaveBeenCalledWith(ROUTES.Root);
    });

    it('goes to the root when the open conversation has a literal %2F in its name', async () => {
      /* The panel id is already decoded once; decoding it again would read `%2F` as a slash. */
      const view = setup({ panelActiveConversationId: 'b/a%2Fb' });
      openDeleteDialog(view, ['escaped']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(mocks.navigate).toHaveBeenCalledWith(ROUTES.Root);
    });

    it('stays where it is when the open conversation was not deleted', async () => {
      const view = setup({ panelActiveConversationId: 'b/shared' });
      openDeleteDialog(view, ['owned1'], ['owned1', 'shared']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it('reports a partial failure once, keeps the mode on and closes the dialog', async () => {
      mocks.deleteConversations.mockResolvedValue({
        requested: 2,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [{ id: 'conversations/b/owned2', code: 'UPSTREAM_ERROR' }],
      });
      const view = setup();
      act(() => view.result.current.enterSelectionMode());
      openDeleteDialog(view, ['owned1', 'owned2']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(mocks.showErrorNotification).toHaveBeenCalledWith({
        message: 'conversationPanel.selection.deletePartialError:1',
      });
      expect(mocks.showSuccessNotification).not.toHaveBeenCalled();
      expect(view.result.current.isSelectionMode).toBe(true);
      expect(view.result.current.bulkDelete.isOpen).toBe(false);
    });

    it('does not leave the open conversation when only that one failed to delete', async () => {
      mocks.deleteConversations.mockResolvedValue({
        requested: 2,
        deleted: 1,
        alreadyAbsent: 0,
        failed: [{ id: 'conversations/b/owned2', code: 'UPSTREAM_ERROR' }],
      });
      const view = setup({ panelActiveConversationId: 'b/owned2' });
      openDeleteDialog(view, ['owned1', 'owned2']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it('keeps the dialog open with an inline error when every conversation failed', async () => {
      mocks.deleteConversations.mockResolvedValue({
        requested: 1,
        deleted: 0,
        alreadyAbsent: 0,
        failed: [{ id: 'conversations/b/owned1', code: 'UPSTREAM_ERROR' }],
      });
      const view = setup();
      act(() => view.result.current.enterSelectionMode());
      openDeleteDialog(view, ['owned1']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(view.result.current.bulkDelete.isOpen).toBe(true);
      expect(view.result.current.bulkDelete.error).toBe(
        'conversationPanel.selection.deleteError',
      );
      expect(mocks.showErrorNotification).not.toHaveBeenCalled();
      expect(mocks.showSuccessNotification).not.toHaveBeenCalled();
      expect(view.result.current.isSelectionMode).toBe(true);
    });

    it('keeps the dialog open with an inline error when the request throws', async () => {
      mocks.deleteConversations.mockRejectedValue(new Error('network'));
      const view = setup();
      openDeleteDialog(view, ['owned1']);

      await act(() => view.result.current.bulkDelete.onConfirm());

      expect(view.result.current.bulkDelete.isOpen).toBe(true);
      expect(view.result.current.bulkDelete.error).toBe(
        'conversationPanel.selection.deleteError',
      );
    });

    it('does not close the dialog while the deletion runs', async () => {
      let finish: (result: ConversationDeletionResultDto) => void = () =>
        undefined;
      mocks.deleteConversations.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      const view = setup();
      openDeleteDialog(view, ['owned1']);

      let confirmation: Promise<void> | undefined;
      act(() => {
        confirmation = view.result.current.bulkDelete.onConfirm();
      });
      expect(view.result.current.bulkDelete.isRunning).toBe(true);
      act(() => view.result.current.bulkDelete.onClose());
      expect(view.result.current.bulkDelete.isOpen).toBe(true);

      await act(async () => {
        finish(okResult(['conversations/b/owned1']));
        await confirmation;
      });
      expect(view.result.current.bulkDelete.isOpen).toBe(false);
    });
  });
});
