import {
  ConversationExportMode,
  useConversationExport,
  useConversationImport,
} from '@epam/ai-dial-chat-hooks/conversation-transfer';
import {
  ConversationTransferErrorCode,
  ConversationTransferJobStatus,
  ConversationTransferSubjectKind,
  ConversationTransferWarningCode,
} from '@epam/ai-dial-chat-shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUiFeature } from '../../../hooks/useUiFeature';
import ConversationPanelView from '../ConversationPanelView';
import {
  DELETE_ALL_LABEL,
  mockShowNotification,
  mockCancelJob,
  mockCancelImportJob,
  mockExportSingle,
  mockExportAll,
  mockExportSelected,
  mockDismissJob,
  mockRetryJob,
  mockImportConversations,
  mockDismissImportJob,
  mockRetryImportJob,
  EXPORT_LABEL,
  EXPORT_ALL_LABEL,
  getQueuePanels,
  defaultProps,
  openDropdown,
  setupConversationPanelView,
} from './conversation-panel-view-fixtures';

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

  describe('ConversationPanelView — export/import notification mapping', () => {
    it('maps a successful single-conversation export to a success notification with the title', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const params = vi.mocked(useConversationExport).mock.calls.at(-1)?.[0];

      params?.onSuccess?.({ jobId: 'job-1', titles: ['My Chat'] });

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'conversationExport.successSingle',
        }),
      );
    });

    it('maps a successful export of picked conversations to a success notification with the count', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const params = vi.mocked(useConversationExport).mock.calls.at(-1)?.[0];

      params?.onSuccess?.({ jobId: 'job-1', count: 3 });

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'conversationExport.successSelected',
        }),
      );
    });

    it('maps skipped conversations to one warning notification', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const params = vi.mocked(useConversationExport).mock.calls.at(-1)?.[0];

      params?.onWarning?.({
        jobId: 'job-1',
        code: ConversationTransferWarningCode.ConversationSkipped,
        names: ['Two', 'Four'],
      });

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'conversationExport.warningConversationsSkipped',
        }),
      );
    });

    it('shows the skipped conversations on the warning row of the export queue', () => {
      vi.mocked(useConversationExport).mockReturnValue({
        jobs: [
          {
            id: 'job-1',
            subject: {
              kind: ConversationTransferSubjectKind.Selected,
              count: 3,
            },
            status: ConversationTransferJobStatus.Warning,
            fileName: 'picked.json',
            progress: { percent: 100 },
            warningCode: ConversationTransferWarningCode.ConversationSkipped,
            warningNames: ['Two'],
          },
        ],
        exportSingle: mockExportSingle,
        exportAll: mockExportAll,
        exportSelected: mockExportSelected,
        cancelJob: mockCancelJob,
        dismissJob: mockDismissJob,
        retryJob: mockRetryJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(
        screen.getByRole('img', {
          name: 'conversationExport.warningConversationsSkipped',
        }),
      ).toBeTruthy();
    });

    it('suppresses the export error notification for an unauthorized failure', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const params = vi.mocked(useConversationExport).mock.calls.at(-1)?.[0];
      mockShowNotification.mockClear();

      params?.onError?.({
        jobId: 'job-1',
        code: ConversationTransferErrorCode.Unauthorized,
      });

      expect(mockShowNotification).not.toHaveBeenCalled();
    });

    it('maps an import UnsupportedFormat error to the unsupported-format notification', () => {
      render(<ConversationPanelView {...defaultProps} />);
      const params = vi.mocked(useConversationImport).mock.calls.at(-1)?.[0];
      mockShowNotification.mockClear();

      params?.onError?.({
        jobId: 'imp-1',
        code: ConversationTransferErrorCode.UnsupportedFormat,
      });

      expect(mockShowNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'conversationImport.unsupportedFormat',
        }),
      );
    });
  });

  describe('ConversationPanelView — export', () => {
    it('hides the row Export item and Export all when hide-conversation-export is on', () => {
      vi.mocked(useUiFeature).mockReturnValue(true);
      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.queryByText(EXPORT_LABEL)).toBeNull();
      openDropdown();
      expect(
        screen.queryByRole('button', { name: EXPORT_ALL_LABEL }),
      ).toBeNull();
      expect(
        screen.getAllByRole('button', { name: DELETE_ALL_LABEL }),
      ).toHaveLength(1);
    });

    it('row action list contains an Export item (submenu trigger, no onClick of its own)', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.getByText(EXPORT_LABEL)).toBeTruthy();
    });

    it('the Export submenu offers "with attachments" and "without attachments" — no modal', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(
        screen.getByRole('button', {
          name: 'conversationExport.withAttachmentsOption',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: 'conversationExport.withoutAttachmentsOption',
        }),
      ).toBeTruthy();
      expect(mockExportSingle).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('choosing "with attachments" calls exportSingle with the conversation id, title, and mode', () => {
      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(
        screen.getByRole('button', {
          name: 'conversationExport.withAttachmentsOption',
        }),
      );

      expect(mockExportSingle).toHaveBeenCalledWith(
        'conv1',
        'Chat 1',
        ConversationExportMode.WithAttachments,
      );
    });

    it('choosing "without attachments" calls exportSingle with the conversation id, title, and mode', () => {
      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(
        screen.getByRole('button', {
          name: 'conversationExport.withoutAttachmentsOption',
        }),
      );

      expect(mockExportSingle).toHaveBeenCalledWith(
        'conv1',
        'Chat 1',
        ConversationExportMode.WithoutAttachments,
      );
    });

    it('shows the non-modal export queue while jobs are present', () => {
      vi.mocked(useConversationExport).mockReturnValue({
        jobs: [
          {
            id: 'job-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Chat 1',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-1.dial',
            progress: { percent: 0 },
          },
        ],
        exportSingle: mockExportSingle,
        exportAll: mockExportAll,
        exportSelected: mockExportSelected,
        cancelJob: mockCancelJob,
        dismissJob: mockDismissJob,
        retryJob: mockRetryJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(getQueuePanels()).toHaveLength(1);
      expect(screen.getByText('export-1.dial')).toBeTruthy();
      expect(screen.queryByText('Chat 1')).toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('hides the export queue when there are no jobs', () => {
      render(<ConversationPanelView {...defaultProps} />);
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('clicking cancel on a queue job calls cancelJob with its id', () => {
      vi.mocked(useConversationExport).mockReturnValue({
        jobs: [
          {
            id: 'job-2',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Chat 2',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-2.dial',
            progress: { percent: 0 },
          },
        ],
        exportSingle: mockExportSingle,
        exportAll: mockExportAll,
        exportSelected: mockExportSelected,
        cancelJob: mockCancelJob,
        dismissJob: mockDismissJob,
        retryJob: mockRetryJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Cancel exporting "export-2.dial"',
        }),
      );

      expect(mockCancelJob).toHaveBeenCalledWith('job-2');
      expect(mockDismissJob).not.toHaveBeenCalled();
    });

    it('shows a failed export reason instead of a retry control', () => {
      vi.mocked(useConversationExport).mockReturnValue({
        jobs: [
          {
            id: 'job-3',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Chat 3',
            },
            status: ConversationTransferJobStatus.Failed,
            fileName: 'export-3.dial',
            progress: { percent: 0 },
          },
        ],
        exportSingle: mockExportSingle,
        exportAll: mockExportAll,
        exportSelected: mockExportSelected,
        cancelJob: mockCancelJob,
        dismissJob: mockDismissJob,
        retryJob: mockRetryJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(
        screen.getByRole('img', { name: 'Export failed. Please try again.' }),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
    });

    it('renders the real export queue with its translated collapse label', () => {
      vi.mocked(useConversationExport).mockReturnValue({
        jobs: [
          {
            id: 'job-label',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Chat Label',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-4.dial',
            progress: { percent: 0 },
          },
        ],
        exportSingle: mockExportSingle,
        exportAll: mockExportAll,
        exportSelected: mockExportSelected,
        cancelJob: mockCancelJob,
        dismissJob: mockDismissJob,
        retryJob: mockRetryJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(
        screen.getByRole('button', {
          name: 'Collapse queue',
        }),
      ).toBeTruthy();
    });
  });

  describe('ConversationPanelView — separate import/export transfer queues', () => {
    it.each([
      { names: ['absent.pdf'], expectedNames: '"absent.pdf"' },
      {
        names: ['absent.pdf', 'missing.txt'],
        expectedNames: '"absent.pdf", "missing.txt"',
      },
      {
        names: ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf', 'f.pdf'],
        expectedNames:
          '"a.pdf", "b.pdf", "c.pdf", "d.pdf", "e.pdf" and 1 other',
      },
    ])(
      'names skipped attachments in the notification and their own queue row: $expectedNames',
      ({ names, expectedNames }) => {
        const makeWarningJob = (id: string, warningNames: string[]) => ({
          id,
          subject: { kind: ConversationTransferSubjectKind.All as const },
          status: ConversationTransferJobStatus.Warning,
          fileName: id + '.dial',
          progress: { percent: 100 },
          warningCode: ConversationTransferWarningCode.AttachmentSkipped,
          warningNames,
        });
        vi.mocked(useConversationImport).mockReturnValue({
          jobs: [
            makeWarningJob('imp-1', names),
            makeWarningJob('imp-2', ['other.pdf']),
          ],
          importConversations: mockImportConversations,
          cancelJob: mockCancelImportJob,
          dismissJob: mockDismissImportJob,
          retryJob: mockRetryImportJob,
          dismissAll: vi.fn(),
        });

        render(<ConversationPanelView {...defaultProps} />);
        const message =
          expectedNames + ' could not be uploaded and were skipped.';
        expect(screen.getByRole('img', { name: message })).toBeTruthy();
        expect(
          screen.getByRole('img', {
            name: '"other.pdf" could not be uploaded and were skipped.',
          }),
        ).toBeTruthy();

        const params = vi.mocked(useConversationImport).mock.calls.at(-1)?.[0];
        params?.onWarning?.({
          jobId: 'imp-1',
          code: ConversationTransferWarningCode.AttachmentSkipped,
          names,
        });
        expect(mockShowNotification).toHaveBeenCalledWith(
          expect.objectContaining({ message }),
        );
      },
    );

    it.each([{ warningNames: undefined }, { warningNames: [] }])(
      'uses a generic warning for a job without names: %j',
      ({ warningNames }) => {
        vi.mocked(useConversationImport).mockReturnValue({
          jobs: [
            {
              id: 'imp-legacy',
              subject: { kind: ConversationTransferSubjectKind.All },
              status: ConversationTransferJobStatus.Warning,
              fileName: 'legacy.dial',
              progress: { percent: 100 },
              warningCode: ConversationTransferWarningCode.AttachmentSkipped,
              warningNames,
            },
          ],
          importConversations: mockImportConversations,
          cancelJob: mockCancelImportJob,
          dismissJob: mockDismissImportJob,
          retryJob: mockRetryImportJob,
          dismissAll: vi.fn(),
        });

        render(<ConversationPanelView {...defaultProps} />);
        expect(
          screen.getByRole('img', {
            name: 'Some attachments could not be uploaded and were skipped.',
          }),
        ).toBeTruthy();
      },
    );

    it('shows an import job in its own non-modal queue', () => {
      vi.mocked(useConversationImport).mockReturnValue({
        jobs: [
          {
            id: 'imp-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Imported Chat',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-5.dial',
            progress: { percent: 0 },
          },
        ],
        importConversations: mockImportConversations,
        cancelJob: mockCancelImportJob,
        dismissJob: mockDismissImportJob,
        retryJob: mockRetryImportJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(getQueuePanels()).toHaveLength(1);
      expect(screen.getByText('export-5.dial')).toBeTruthy();
      expect(screen.queryByText('Imported Chat')).toBeNull();
    });

    it('renders two separate queues with their own titles when both import and export jobs are present', () => {
      vi.mocked(useConversationExport).mockReturnValue({
        jobs: [
          {
            id: 'job-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Chat 1',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-6.dial',
            progress: { percent: 0 },
          },
        ],
        exportSingle: mockExportSingle,
        exportAll: mockExportAll,
        exportSelected: mockExportSelected,
        cancelJob: mockCancelJob,
        dismissJob: mockDismissJob,
        retryJob: mockRetryJob,
        dismissAll: vi.fn(),
      });
      vi.mocked(useConversationImport).mockReturnValue({
        jobs: [
          {
            id: 'imp-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Imported Chat',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-7.dial',
            progress: { percent: 0 },
          },
        ],
        importConversations: mockImportConversations,
        cancelJob: mockCancelImportJob,
        dismissJob: mockDismissImportJob,
        retryJob: mockRetryImportJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(getQueuePanels()).toHaveLength(2);
      expect(screen.getByText('Exporting 1 file')).toBeTruthy();
      expect(screen.getByText('Importing 1 file')).toBeTruthy();
    });

    it('shows the Importing title when only import jobs are present', () => {
      vi.mocked(useConversationImport).mockReturnValue({
        jobs: [
          {
            id: 'imp-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Imported Chat',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-8.dial',
            progress: { percent: 0 },
          },
        ],
        importConversations: mockImportConversations,
        cancelJob: mockCancelImportJob,
        dismissJob: mockDismissImportJob,
        retryJob: mockRetryImportJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(screen.getByText('Importing 1 file')).toBeTruthy();
    });

    it('shows the Exporting title when only export jobs are present', () => {
      vi.mocked(useConversationExport).mockReturnValue({
        jobs: [
          {
            id: 'job-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Chat 1',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-9.dial',
            progress: { percent: 0 },
          },
        ],
        exportSingle: mockExportSingle,
        exportAll: mockExportAll,
        exportSelected: mockExportSelected,
        cancelJob: mockCancelJob,
        dismissJob: mockDismissJob,
        retryJob: mockRetryJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(screen.getByText('Exporting 1 file')).toBeTruthy();
    });

    it('wires the import queue cancel button to the import hook', () => {
      vi.mocked(useConversationImport).mockReturnValue({
        jobs: [
          {
            id: 'imp-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Imported Chat',
            },
            status: ConversationTransferJobStatus.InProgress,
            fileName: 'export-10.dial',
            progress: { percent: 0 },
          },
        ],
        importConversations: mockImportConversations,
        cancelJob: mockCancelImportJob,
        dismissJob: mockDismissImportJob,
        retryJob: mockRetryImportJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Cancel importing "export-10.dial"',
        }),
      );

      expect(mockCancelImportJob).toHaveBeenCalledWith('imp-1');
      expect(mockCancelJob).not.toHaveBeenCalled();
    });

    it('shows a failed import reason instead of a retry control', () => {
      vi.mocked(useConversationImport).mockReturnValue({
        jobs: [
          {
            id: 'imp-1',
            subject: {
              kind: ConversationTransferSubjectKind.Single,
              title: 'Imported Chat',
            },
            status: ConversationTransferJobStatus.Failed,
            fileName: 'export-11.dial',
            progress: { percent: 0 },
          },
        ],
        importConversations: mockImportConversations,
        cancelJob: mockCancelImportJob,
        dismissJob: mockDismissImportJob,
        retryJob: mockRetryImportJob,
        dismissAll: vi.fn(),
      });

      render(<ConversationPanelView {...defaultProps} />);

      expect(
        screen.getByRole('img', { name: 'Import failed. Please try again.' }),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
    });
  });
});
