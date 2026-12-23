import {
  useLatestCanvasRequest,
  AttachmentCanvasProvider,
} from '@epam/ai-dial-attachment-canvas';
import type {
  ScheduledTaskDto,
  ScheduledTaskRunDto,
} from '@epam/ai-dial-chat-api-client';
import type { DisplayAttachment, Message } from '@epam/ai-dial-chat-shared';
import {
  AttachmentType,
  MarkdownImagePolicyProvider,
  messageAttachmentToDisplayAttachment,
  MIMEType,
  RequestStatus,
} from '@epam/ai-dial-chat-shared';
import type { QuotationSource } from '@epam/ai-dial-source-panel';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAttachmentDisplayResolvers } from '../../../utils/attachment-display-resolvers';
import ConversationSourcesPanelContainer from '../ConversationSourcesPanel';

let startCanvasRequest: () => () => boolean;
const CanvasRequestProbe = () => {
  const startRequest = useLatestCanvasRequest();
  useEffect(() => {
    startCanvasRequest = startRequest;
  }, [startRequest]);
  return null;
};
const CanvasTestWrapper = ({ children }: { children: ReactNode }) => (
  <AttachmentCanvasProvider>
    <CanvasRequestProbe />
    {children}
  </AttachmentCanvasProvider>
);
vi.mock('../../../context/SkillsContext', () => ({
  useSkills: () => ({ skills: [], publicSkills: [], sharedWithMe: [] }),
}));
vi.mock('../../../server-api/skills.api', () => ({
  getSkillMetadata: vi.fn().mockRejectedValue(new Error('Unavailable')),
}));

const mockNavigate = vi.fn();
vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
}));

let mockConversations: { id: string; isUnread?: boolean }[] = [];
const MockConversationsContext = createContext<
  typeof mockConversations | undefined
>(undefined);
vi.mock('../../../context/ConversationsContext', () => ({
  useConversations: () => ({
    conversations: useContext(MockConversationsContext) ?? mockConversations,
  }),
}));

const mockDownloadAttachment = vi.fn();
const mockHandleAttachmentClick = vi.fn();
const mockHandleClose = vi.fn();
const mockRetryTask = vi.fn();
const mockLoadMore = vi.fn();
const mockRefetch = vi.fn();

let mockUploaded: DisplayAttachment[] = [];
let mockGenerated: DisplayAttachment[] = [];
let mockSources: QuotationSource[] = [];
const mockOpenAttachmentCanvas = vi.hoisted(() => vi.fn());

const activeScheduledTaskMock = vi.hoisted(() => ({
  status: 'not-a-task-conversation' as
    'resolving' | 'not-a-task-conversation' | 'task-conversation',
  scheduleId: undefined as string | undefined,
  runId: undefined as string | undefined,
  conversationUpdatedAt: undefined as number | undefined,
  conversationTitle: undefined as string | undefined,
  taskState: 'idle' as 'idle' | 'loading' | 'error' | 'unavailable' | 'success',
  task: null as ScheduledTaskDto | null,
  taskError: null as Error | null,
  historyItems: [] as ScheduledTaskRunDto[],
  historyIsLoading: false,
  historyIsLoadingMore: false,
  historyError: null as Error | null,
  historyHasMore: false,
}));

vi.mock('@epam/ai-dial-source-panel', () => ({
  ConversationSourcesPanel: ({
    onDownloadAll,
    title,
    additionalSections,
    sources,
    onSourceClick,
    uploaded,
    onAttachmentClick,
  }: {
    onDownloadAll?: () => void;
    title?: ReactNode;
    additionalSections?: ReactNode;
    sources?: QuotationSource[];
    onSourceClick?: (source: QuotationSource) => void;
    uploaded?: DisplayAttachment[];
    onAttachmentClick?: (attachment: DisplayAttachment) => void;
  }) => (
    <div>
      {title && <h1>{title}</h1>}
      {additionalSections}
      {uploaded?.map((attachment) => (
        <button
          key={attachment.id}
          type="button"
          onClick={() => onAttachmentClick?.(attachment)}
        >
          {`Open ${attachment.name}`}
        </button>
      ))}
      {sources?.map((source) => (
        <button
          key={source.url}
          type="button"
          onClick={() => onSourceClick?.(source)}
        >
          {source.title}
        </button>
      ))}
      {onDownloadAll && (
        <button
          type="button"
          aria-label="Download all"
          onClick={onDownloadAll}
        />
      )}
    </div>
  ),
}));

let mockSidebarConversationModelId: string | undefined;
let mockSidebarIsOpen = true;
const mockSidebarMessages: Message[] = [];
/* Messages argument of every `useConversationSources` call, in order. */
const sourcesDerivationInputs: Message[][] = [];

vi.mock('../../../context/SourcesSidebarContext', () => ({
  useSourcesSidebar: () => ({
    handleClose: mockHandleClose,
    isOpen: mockSidebarIsOpen,
  }),
  useSourcesSidebarData: () => ({
    messages: mockSidebarMessages,
    conversationModelId: mockSidebarConversationModelId,
  }),
}));

const mockRouteConversationId = vi.hoisted(() => ({
  value: null as string | null,
}));

vi.mock('../../../context/ActiveScheduledTaskContext', () => ({
  useActiveScheduledTask: () => ({
    routeConversationId: mockRouteConversationId.value,
    status: activeScheduledTaskMock.status,
    scheduleId: activeScheduledTaskMock.scheduleId,
    runId: activeScheduledTaskMock.runId,
    conversationUpdatedAt: activeScheduledTaskMock.conversationUpdatedAt,
    conversationTitle: activeScheduledTaskMock.conversationTitle,
    taskState: activeScheduledTaskMock.taskState,
    task: activeScheduledTaskMock.task,
    taskError: activeScheduledTaskMock.taskError,
    retryTask: mockRetryTask,
    history: {
      items: activeScheduledTaskMock.historyItems,
      isLoading: activeScheduledTaskMock.historyIsLoading,
      isLoadingMore: activeScheduledTaskMock.historyIsLoadingMore,
      error: activeScheduledTaskMock.historyError,
      hasMore: activeScheduledTaskMock.historyHasMore,
      loadMore: mockLoadMore,
      refetch: mockRefetch,
    },
  }),
}));

vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({
    items: [
      { id: 'gpt-5', displayName: 'GPT-5' },
      { id: 'gpt-4o', displayName: 'GPT-4o' },
    ],
  }),
}));

vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-attachment-canvas')>();
  return {
    ...actual,
    useOpenAttachmentCanvas: () => ({
      openAttachmentCanvas: mockOpenAttachmentCanvas,
    }),
  };
});

vi.mock('../../../hooks/attachment/useAttachmentCanvasResolvers', () => ({
  useAttachmentCanvasResolvers: () => ({ resolvers: {}, options: {} }),
}));

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: () => false,
}));

vi.mock('@epam/ai-dial-chat-hooks/attachments', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/attachments')
    >();
  return {
    ...actual,
    downloadAttachment: (attachment: DisplayAttachment) =>
      mockDownloadAttachment(attachment),
    useAttachmentAction: () => ({
      handleAttachmentClick: mockHandleAttachmentClick,
    }),
  };
});

vi.mock(
  '@epam/ai-dial-chat-hooks/conversation-sources',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('@epam/ai-dial-chat-hooks/conversation-sources')
      >();
    return {
      ...actual,
      useConversationSources: (messages: Message[]) => {
        sourcesDerivationInputs.push(messages);
        return {
          uploaded: mockUploaded,
          generated: mockGenerated,
          sources: mockSources,
        };
      },
    };
  },
);

vi.mock('@epam/ai-dial-chat-hooks/file-manager', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/file-manager')
    >();
  return {
    ...actual,
    isDialFileId: (url: string) => url.startsWith('files/'),
  };
});

vi.mock('@epam/ai-dial-chat-hooks/viewport-layout', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/viewport-layout')
    >();
  return {
    ...actual,
    usePanelMaxWidth: () => 800,
  };
});

vi.mock('../../../hooks/sources-sidebar/useSourcesPanelWidth', () => ({
  useSourcesPanelWidth: () => [undefined, vi.fn()],
  useSourcesPanelMaxWidth: () => 800,
}));

vi.mock('../../../utils/dial-file', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/dial-file')>()),
  resolveAttachmentDownloadUrl: (fileId: string) =>
    `/api/v1/files/download?path=${fileId}`,
}));

const makeAttachment = (
  name: string,
  overrides?: Partial<DisplayAttachment>,
): DisplayAttachment => ({
  id: name,
  name,
  contentType: 'application/pdf',
  type: AttachmentType.File,
  status: RequestStatus.Idle,
  ...overrides,
});

const resetActiveScheduledTaskMock = () => {
  mockRouteConversationId.value = null;
  activeScheduledTaskMock.status = 'not-a-task-conversation';
  activeScheduledTaskMock.scheduleId = undefined;
  activeScheduledTaskMock.runId = undefined;
  activeScheduledTaskMock.conversationUpdatedAt = undefined;
  activeScheduledTaskMock.conversationTitle = undefined;
  activeScheduledTaskMock.taskState = 'idle';
  activeScheduledTaskMock.task = null;
  activeScheduledTaskMock.taskError = null;
  activeScheduledTaskMock.historyItems = [];
  activeScheduledTaskMock.historyIsLoading = false;
  activeScheduledTaskMock.historyIsLoadingMore = false;
  activeScheduledTaskMock.historyError = null;
  activeScheduledTaskMock.historyHasMore = false;
};

describe('ConversationSourcesPanelContainer — derivation while closed', () => {
  afterEach(() => {
    mockSidebarIsOpen = true;
    sourcesDerivationInputs.length = 0;
  });

  it('keeps deriving from the last open messages once the sidebar closes, so the closing panel does not flash its empty state', () => {
    const { rerender } = render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    mockSidebarIsOpen = false;
    rerender(<ConversationSourcesPanelContainer />);

    expect(sourcesDerivationInputs[sourcesDerivationInputs.length - 1]).toBe(
      mockSidebarMessages,
    );
  });

  it('derives sources from an empty list while the sidebar has never been open', () => {
    mockSidebarIsOpen = false;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    const lastInput =
      sourcesDerivationInputs[sourcesDerivationInputs.length - 1];
    expect(lastInput).not.toBe(mockSidebarMessages);
    expect(lastInput).toEqual([]);
  });

  it('derives sources from the published messages while the sidebar is open', () => {
    mockSidebarIsOpen = true;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(sourcesDerivationInputs[sourcesDerivationInputs.length - 1]).toBe(
      mockSidebarMessages,
    );
  });
});

describe('ConversationSourcesPanelContainer — download all', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockUploaded = [];
    mockGenerated = [];
    mockConversations = [];
    mockSidebarConversationModelId = undefined;
    resetActiveScheduledTaskMock();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hides the download-all button when there is no downloadable attachment', () => {
    mockUploaded = [
      makeAttachment('reference.pdf', { url: 'https://external.com/f.pdf' }),
    ];
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
  });

  /*
   * Regression: the lib predicate accepts any project file id, so a file no
   * BFF route serves showed a button whose click downloaded nothing.
   */
  it('hides the download-all button when the only project file has no download route', () => {
    mockUploaded = [
      makeAttachment('notes.pdf', {
        url: 'projects/bucket/q4/files/conversations/notes.pdf',
      }),
    ];
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
  });

  it('renders the download-all button for a project output', () => {
    mockUploaded = [
      makeAttachment('report.pdf', {
        url: 'projects/bucket/q4/files/artifacts/report.pdf',
      }),
    ];
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(screen.getByRole('button', { name: 'Download all' })).toBeTruthy();
  });

  it('renders the download-all button enabled when a downloadable attachment is present', () => {
    mockUploaded = [
      makeAttachment('upload.pdf', { url: 'files/bucket/f.pdf' }),
    ];
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(
      (
        screen.getByRole('button', {
          name: 'Download all',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });
});

describe('ConversationSourcesPanelContainer — scheduled-task sections', () => {
  it('shows a saved skill fallback in task Details', async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Task',
      prompt: '',
      skillUrls: ['skills/public/deleted'],
    } as ScheduledTaskDto;
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    await userEvent.click(
      screen.getByRole('button', {
        name: 'scheduledTasks.create.detailsSectionTitle',
      }),
    );
    expect(screen.getByText('skills/public/deleted')).toBeTruthy();
  });

  it('shows the deployment used for the run in Details, not the schedule current model', async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
      model: 'gpt-5',
      prompt: 'Do the thing',
    } as ScheduledTaskDto;
    mockSidebarConversationModelId = 'gpt-4o';

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    await userEvent.click(
      screen.getByRole('button', {
        name: 'scheduledTasks.create.detailsSectionTitle',
      }),
    );

    expect(screen.getByText('GPT-4o')).toBeTruthy();
    expect(screen.queryByText('GPT-5')).toBeNull();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mockUploaded = [];
    mockGenerated = [];
    mockConversations = [];
    mockSidebarConversationModelId = undefined;
    resetActiveScheduledTaskMock();
  });

  it('renders no History/Details sections for a non-task conversation', () => {
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(screen.queryByText('scheduledTasks.detail.historyTitle')).toBeNull();
    expect(
      screen.queryByText('scheduledTasks.create.detailsSectionTitle'),
    ).toBeNull();
  });

  it('renders History and Details for a scheduled-task conversation even with no files/sources', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
      model: 'gpt-5',
      prompt: 'Do the thing',
    } as ScheduledTaskDto;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(screen.getByText('scheduledTasks.detail.historyTitle')).toBeTruthy();
    expect(
      screen.getByText('scheduledTasks.create.detailsSectionTitle'),
    ).toBeTruthy();
  });

  it('shows History as unavailable without a retry action when the task details are unavailable', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'unavailable';
    activeScheduledTaskMock.task = null;
    activeScheduledTaskMock.historyError = new Error('Not found');

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(
      screen.getByText(
        'scheduledTasks.conversationPanel.historyUnavailableLabel',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText('scheduledTasks.detail.historyErrorLabel'),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: 'buttons.retry' })).toBeNull();
  });

  it('shows the task display name as the panel title once loaded', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Weekly digest' }),
    ).toBeTruthy();
  });

  it('falls back to the conversation title while the task is loading', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'loading';
    activeScheduledTaskMock.conversationTitle = 'Weekly AI Research Digest';

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Weekly AI Research Digest',
      }),
    ).toBeTruthy();
  });

  it('History defaults expanded and Details defaults collapsed', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
      model: 'gpt-5',
      prompt: 'Do the thing',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyItems = [
      { id: 'run-1', status: 'Success', startTime: new Date().toISOString() },
    ];

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    const historyButton = screen.getByRole('button', {
      name: 'scheduledTasks.detail.historyTitle',
    });
    const detailsButton = screen.getByRole('button', {
      name: 'scheduledTasks.create.detailsSectionTitle',
    });
    expect(historyButton.getAttribute('aria-expanded')).toBe('true');
    expect(detailsButton.getAttribute('aria-expanded')).toBe('false');

    expect(historyButton.getAttribute('aria-controls')).toBeTruthy();
    const historyRegion = screen.getByRole('region', {
      name: 'scheduledTasks.detail.historyTitle',
      hidden: true,
    });
    expect(historyRegion).toBeTruthy();
    /* The History rows sit at a 12px start inset instead of the kit's 16px. */
    expect(historyRegion.className).toContain('ps-3');
    /* The title spans render as blocks with py-1 so their own 12/16 line-height beats the kit's dial-body-text strut and the element reaches the 24px design height. */
    expect(
      screen.getByText('scheduledTasks.detail.historyTitle').className,
    ).toContain('block');
    expect(
      screen.getByText('scheduledTasks.detail.historyTitle').className,
    ).toContain('py-1');
    expect(
      screen.getByText('scheduledTasks.create.detailsSectionTitle').className,
    ).toContain('block');
    expect(
      screen.getByText('scheduledTasks.create.detailsSectionTitle').className,
    ).toContain('py-1');
  });

  it('does not render search or download-all when only task sections are present', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(screen.queryByRole('button', { name: 'Download all' })).toBeNull();
  });

  it('shows the "Show more" button only while hasMore is true, wired to loadMore', async () => {
    const user = userEvent.setup();
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyItems = [
      { id: 'run-1', status: 'Success', startTime: new Date().toISOString() },
    ];
    activeScheduledTaskMock.historyHasMore = true;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    const showMoreButton = screen.getByRole('button', {
      name: 'buttons.showMore',
    });
    await user.click(showMoreButton);
    expect(mockLoadMore).toHaveBeenCalledOnce();
  });

  it('hides the "Show more" button once hasMore is false', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyItems = [
      { id: 'run-1', status: 'Success', startTime: new Date().toISOString() },
    ];
    activeScheduledTaskMock.historyHasMore = false;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(
      screen.queryByRole('button', {
        name: 'buttons.showMore',
      }),
    ).toBeNull();
  });

  it('shows a retryable unavailable message in Details when the task fails to load', async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'error';

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    await userEvent.click(
      screen.getByRole('button', {
        name: 'scheduledTasks.create.detailsSectionTitle',
      }),
    );

    expect(
      screen
        .getByText('scheduledTasks.conversationBanner.unavailableLabel')
        .getAttribute('role'),
    ).toBe('status');
  });

  it('a run-history error does not hide the Details section', async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
      model: 'gpt-5',
      prompt: 'Do the thing',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyError = new Error('run-history failed');

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    await userEvent.click(
      screen.getByRole('button', {
        name: 'scheduledTasks.create.detailsSectionTitle',
      }),
    );

    expect(screen.getByText('Do the thing')).toBeTruthy();
  });

  it('renders the Instructions text on the small scale and the field labels secondary', async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
      model: 'gpt-5',
      prompt: 'Do the thing',
    } as ScheduledTaskDto;
    mockSidebarConversationModelId = 'gpt-4o';

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    await userEvent.click(
      screen.getByRole('button', {
        name: 'scheduledTasks.create.detailsSectionTitle',
      }),
    );

    expect(screen.getByText('Do the thing').className).toContain(
      'dial-small-text',
    );
    expect(
      screen.getByText('scheduledTasks.conversationPanel.modelLabel').className,
    ).toMatch(/fieldLabel/);
    expect(
      screen.getByText('scheduledTasks.create.instructionsLabel').className,
    ).toMatch(/fieldLabel/);
  });

  it('a task-detail error does not hide the History section', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'error';
    activeScheduledTaskMock.historyItems = [
      { id: 'run-1', status: 'Success', startTime: new Date().toISOString() },
    ];

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(
      screen.getByRole('button', {
        name: 'scheduledTasks.detail.historyTitle',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('listitem')).toBeTruthy();
  });

  it("retrying History's error does not affect Details (scoped retry)", async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
      model: 'gpt-5',
      prompt: 'Do the thing',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyError = new Error('run-history failed');

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    const historyRetryButtons = screen.getAllByRole('button', {
      name: 'buttons.retry',
    });
    await userEvent.click(historyRetryButtons[0]);

    expect(mockRefetch).toHaveBeenCalledOnce();
    expect(mockRetryTask).not.toHaveBeenCalled();
  });

  it('renders History before Details, both ahead of the existing file/source content', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;
    mockUploaded = [makeAttachment('upload.pdf')];

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    const headingTexts = screen
      .getAllByRole('button')
      .map((btn) => btn.textContent ?? '');
    const historyIndex = headingTexts.findIndex((text) =>
      text.includes('scheduledTasks.detail.historyTitle'),
    );
    const detailsIndex = headingTexts.findIndex((text) =>
      text.includes('scheduledTasks.create.detailsSectionTitle'),
    );
    expect(historyIndex).toBeGreaterThanOrEqual(0);
    expect(detailsIndex).toBeGreaterThan(historyIndex);
  });

  /*
   * The memoized container re-renders through real context updates in
   * production, which the plain-function context mocks here cannot simulate —
   * so the reset-on-schedule-change behavior itself is covered by
   * TaskHistorySection's and TaskDetailsSection's own specs; this only pins
   * the composed default states.
   */
  it('composes History expanded and Details collapsed by default', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    const historyButton = screen.getByRole('button', {
      name: 'scheduledTasks.detail.historyTitle',
    });
    const detailsButton = screen.getByRole('button', {
      name: 'scheduledTasks.create.detailsSectionTitle',
    });
    expect(historyButton.getAttribute('aria-expanded')).toBe('true');
    expect(detailsButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('collapsed Details content is not reachable by keyboard (no focusable descendants)', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
      model: 'gpt-5',
      prompt: 'Do the thing',
    } as ScheduledTaskDto;

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    /*
     * The Accordion keeps collapsed content mounted, so keyboard reachability
     * is governed by the inert wrapper rather than by unmounting.
     */
    const collapsedContent = screen.getByText('Do the thing');
    // eslint-disable-next-line testing-library/no-node-access -- `inert` has no Testing Library query
    expect(collapsedContent.closest('[inert]')).toBeTruthy();
  });

  it('navigates to the conversation route when a History run with a conversationId is activated', async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyItems = [
      {
        id: 'run-2',
        status: 'Success',
        startTime: '2026-07-24T09:01:00.000Z',
        conversationId: 'conversations/bucket/.scheduler/schedule-1/run-2',
      } as ScheduledTaskRunDto,
    ];

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    await userEvent.click(
      screen.getByRole('button', { name: /historyDateAt/ }),
    );

    expect(mockNavigate).toHaveBeenCalledWith(
      '/conversations/bucket/.scheduler/schedule-1/run-2',
    );
  });

  it('does not navigate when a History run has no conversationId', async () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyItems = [
      {
        id: 'run-2',
        status: 'Success',
        startTime: '2026-07-24T09:01:00.000Z',
      } as ScheduledTaskRunDto,
    ];

    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    const row = screen.getByRole('listitem');
    expect(row.getAttribute('role')).toBeNull();

    await userEvent.click(row);

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('updates the History unread indicator when the shared conversation becomes read', () => {
    activeScheduledTaskMock.status = 'task-conversation';
    activeScheduledTaskMock.scheduleId = 'schedule-1';
    activeScheduledTaskMock.runId = 'run-1';
    activeScheduledTaskMock.taskState = 'success';
    activeScheduledTaskMock.task = {
      id: 'schedule-1',
      displayName: 'Weekly digest',
    } as ScheduledTaskDto;
    activeScheduledTaskMock.historyItems = [
      {
        id: 'run-2',
        status: 'Success',
        startTime: '2026-07-24T09:01:00.000Z',
        conversationId: 'conversations/bucket/.scheduler/schedule-1/run-2',
      } as ScheduledTaskRunDto,
    ];
    mockConversations = [
      { id: 'bucket/.scheduler/schedule-1/run-2', isUnread: true },
    ];

    const { rerender } = render(
      <MockConversationsContext.Provider value={mockConversations}>
        <ConversationSourcesPanelContainer />
      </MockConversationsContext.Provider>,
      { wrapper: CanvasTestWrapper },
    );

    expect(
      screen.getByRole('button', {
        name: /conversationPanel\.unreadIndicatorLabel$/,
      }),
    ).toBeTruthy();
    mockConversations = [{ ...mockConversations[0], isUnread: false }];
    rerender(
      <MockConversationsContext.Provider value={mockConversations}>
        <ConversationSourcesPanelContainer />
      </MockConversationsContext.Provider>,
    );
    expect(
      screen.queryByRole('button', {
        name: /conversationPanel\.unreadIndicatorLabel$/,
      }),
    ).toBeNull();
  });
});

describe('ConversationSourcesPanelContainer — source clicks', () => {
  const makeSource = (url: string, contentType = ''): QuotationSource => ({
    url,
    title: 'Report',
    contentType,
  });

  const clickSource = async () => {
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Report' }));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockUploaded = [];
    mockGenerated = [];
    mockSources = [];
    mockConversations = [];
    mockSidebarConversationModelId = undefined;
    resetActiveScheduledTaskMock();
    mockOpenAttachmentCanvas.mockResolvedValue(true);
    vi.spyOn(window, 'open').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens a DIAL PDF page reference through its reference URL and closes the sidebar', async () => {
    mockSources = [makeSource('files/bucket/report.pdf#page=81')];

    await clickSource();

    const [attachment] = mockOpenAttachmentCanvas.mock.lastCall ?? [];
    expect(attachment).toMatchObject({
      referenceUrl: 'files/bucket/report.pdf#page=81',
      contentType: MIMEType.PDF,
    });
    expect(attachment.url).toBeUndefined();
    expect(mockHandleClose).toHaveBeenCalledOnce();
  });

  it('opens an external PDF page reference through its reference URL', async () => {
    mockSources = [makeSource('https://example.com/docs/outlook.pdf#page=12')];

    await clickSource();

    const [attachment] = mockOpenAttachmentCanvas.mock.lastCall ?? [];
    expect(attachment).toMatchObject({
      referenceUrl: 'https://example.com/docs/outlook.pdf#page=12',
    });
    expect(attachment.url).toBeUndefined();
  });

  it('downloads the fragment-free DIAL file when a page reference fails to open', async () => {
    mockOpenAttachmentCanvas.mockResolvedValue(false);
    mockSources = [makeSource('files/bucket/report.pdf#page=81')];

    await clickSource();

    expect(mockHandleAttachmentClick).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'files/bucket/report.pdf',
        referenceUrl: undefined,
      }),
    );
    expect(window.open).not.toHaveBeenCalled();
    expect(mockHandleClose).not.toHaveBeenCalled();
  });

  it('opens an external page reference in a new tab with its page fragment when the canvas fails', async () => {
    mockOpenAttachmentCanvas.mockResolvedValue(false);
    mockSources = [makeSource('https://example.com/docs/outlook.pdf#page=12')];

    await clickSource();

    expect(window.open).toHaveBeenCalledWith(
      'https://example.com/docs/outlook.pdf#page=12',
      '_blank',
      'noopener,noreferrer',
    );
  });

  const supersedeNextOpen = () => {
    mockOpenAttachmentCanvas.mockImplementationOnce(async () => {
      startCanvasRequest();
      return false;
    });
  };

  it('does not download, open a tab or close the sidebar for a click a later click supersedes', async () => {
    supersedeNextOpen();
    mockSources = [makeSource('files/bucket/report.pdf', MIMEType.PDF)];

    await clickSource();

    expect(mockHandleAttachmentClick).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    expect(mockHandleClose).not.toHaveBeenCalled();
  });

  it('does not download or open a tab for a page-reference click a later click supersedes', async () => {
    supersedeNextOpen();
    mockSources = [makeSource('files/bucket/report.pdf#page=81')];

    await clickSource();

    expect(mockHandleAttachmentClick).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
    expect(mockHandleClose).not.toHaveBeenCalled();
  });

  it('opens a PDF without a page fragment through its regular URL', async () => {
    mockSources = [makeSource('files/bucket/report.pdf', MIMEType.PDF)];

    await clickSource();

    const [attachment] = mockOpenAttachmentCanvas.mock.lastCall ?? [];
    expect(attachment).toMatchObject({ url: 'files/bucket/report.pdf' });
    expect(attachment.referenceUrl).toBeUndefined();
  });

  it('opens a web-search redirect URL without a file extension in a new tab', async () => {
    const url =
      'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc';
    mockSources = [makeSource(url, 'text/markdown')];

    await clickSource();

    expect(window.open).toHaveBeenCalledWith(
      url,
      '_blank',
      'noopener,noreferrer',
    );
    expect(mockOpenAttachmentCanvas).not.toHaveBeenCalled();
  });
});

describe('ConversationSourcesPanelContainer — attachment clicks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUploaded = [
      makeAttachment('upload.pdf', { url: 'files/bucket/u.pdf' }),
    ];
    mockGenerated = [];
    mockSources = [];
    mockConversations = [];
    mockSidebarConversationModelId = undefined;
    resetActiveScheduledTaskMock();
    mockOpenAttachmentCanvas.mockResolvedValue(true);
  });

  const clickAttachment = async () => {
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });
    await userEvent.click(
      screen.getByRole('button', { name: 'Open upload.pdf' }),
    );
  };

  it('downloads the attachment when the canvas cannot open it', async () => {
    mockOpenAttachmentCanvas.mockResolvedValue(false);

    await clickAttachment();

    expect(mockHandleAttachmentClick).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'upload.pdf' }),
    );
  });

  it('does not download the attachment when a later click supersedes it', async () => {
    mockOpenAttachmentCanvas.mockImplementationOnce(async () => {
      startCanvasRequest();
      return false;
    });

    await clickAttachment();

    expect(mockHandleAttachmentClick).not.toHaveBeenCalled();
    expect(mockHandleClose).not.toHaveBeenCalled();
  });
});

describe('ConversationSourcesPanelContainer — sidebar reset on subject change', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetActiveScheduledTaskMock();
  });

  /*
   * The reset-on-switch matrix is the useCloseSourcesSidebarOnSubjectChange
   * spec; this only pins the wiring — mounting the container while the
   * sidebar is open does not close it.
   */
  it('does not close the sidebar on initial mount while it is open', () => {
    render(<ConversationSourcesPanelContainer />, {
      wrapper: CanvasTestWrapper,
    });

    expect(mockHandleClose).not.toHaveBeenCalled();
  });
});

describe('ConversationSourcesPanelContainer — image policy', () => {
  const renderWithPolicy = (isImageAllowed: () => boolean) =>
    render(<ConversationSourcesPanelContainer />, {
      wrapper: ({ children }) => (
        <MarkdownImagePolicyProvider policy={{ isImageAllowed }}>
          <CanvasTestWrapper>{children}</CanvasTestWrapper>
        </MarkdownImagePolicyProvider>
      ),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mockUploaded = [];
    mockGenerated = [];
    mockSources = [];
    mockConversations = [];
    mockSidebarConversationModelId = undefined;
    resetActiveScheduledTaskMock();
    mockOpenAttachmentCanvas.mockResolvedValue(false);
    vi.spyOn(window, 'open').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['image/png', '', 'text/markdown'])(
    'stops a refused image source (%s) before any canvas, download or new tab',
    async (contentType) => {
      mockSources = [
        {
          url: 'https://evil.example/leak.png',
          title: 'Report',
          contentType,
        },
      ];
      renderWithPolicy(() => false);

      await userEvent.click(screen.getByRole('button', { name: 'Report' }));

      expect(mockOpenAttachmentCanvas).not.toHaveBeenCalled();
      expect(mockHandleAttachmentClick).not.toHaveBeenCalled();
      expect(window.open).not.toHaveBeenCalled();
    },
  );

  it('still opens an allowed external image source in the canvas', async () => {
    mockSources = [
      {
        url: 'https://CDN.example/ok.png',
        title: 'Report',
        contentType: 'text/markdown',
      },
    ];
    renderWithPolicy(() => true);

    await userEvent.click(screen.getByRole('button', { name: 'Report' }));

    expect(mockOpenAttachmentCanvas).toHaveBeenCalledOnce();
    expect(mockOpenAttachmentCanvas.mock.calls[0][0]).toMatchObject({
      type: AttachmentType.Image,
      contentType: 'image/png',
      previewUrl: 'https://cdn.example/ok.png',
    });
  });

  it('skips a revoked image in a pending bulk download and keeps the remaining file', async () => {
    mockUploaded = [
      makeAttachment('first.pdf', { url: 'files/b/first.pdf' }),
      makeAttachment('image.png', {
        url: 'files/b/image.png',
        contentType: 'image/png',
        type: AttachmentType.Link,
      }),
      makeAttachment('last.pdf', { url: 'files/b/last.pdf' }),
    ];
    const view = (allowed: boolean) => (
      <MarkdownImagePolicyProvider policy={{ isImageAllowed: () => allowed }}>
        <CanvasTestWrapper>
          <ConversationSourcesPanelContainer />
        </CanvasTestWrapper>
      </MarkdownImagePolicyProvider>
    );
    const { rerender } = render(view(true));
    await userEvent.click(screen.getByRole('button', { name: 'Download all' }));
    rerender(view(false));
    await waitFor(() =>
      expect(mockDownloadAttachment).toHaveBeenCalledWith(mockUploaded[2]),
    );
    expect(
      mockDownloadAttachment.mock.calls.map(([attachment]) => attachment.name),
    ).toEqual(['first.pdf', 'last.pdf']);
  });

  it('keeps a DIAL image with an article source and skips a revoked image reference in a bulk download', async () => {
    const mapped = (title: string, referenceType: string) =>
      messageAttachmentToDisplayAttachment(
        {
          title,
          type: 'image/png',
          url: 'files/demo/' + title,
          reference_type: referenceType,
          reference_url: 'https://sources.example/item',
        },
        createAttachmentDisplayResolvers(() => true),
      );
    const article = mapped('chart.png', 'text/html');
    const image = mapped('map.png', 'image/png');
    const last = makeAttachment('last.pdf', { url: 'files/demo/last.pdf' });
    mockUploaded = [article, image, last];
    mockOpenAttachmentCanvas.mockResolvedValue(true);
    const view = (allowed: boolean) => (
      <MarkdownImagePolicyProvider
        policy={{
          isImageAllowed: (_url, { isSameOrigin }) => isSameOrigin || allowed,
        }}
      >
        <CanvasTestWrapper>
          <ConversationSourcesPanelContainer />
        </CanvasTestWrapper>
      </MarkdownImagePolicyProvider>
    );
    const { rerender } = render(view(true));
    /* Revoke before even the first queued download can run. */
    fireEvent.click(screen.getByRole('button', { name: 'Download all' }));
    rerender(view(false));
    await userEvent.click(
      screen.getByRole('button', { name: 'Open chart.png' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open map.png' }));
    expect(mockOpenAttachmentCanvas).toHaveBeenCalledOnce();
    expect(mockOpenAttachmentCanvas.mock.calls[0][0]).toBe(article);
    await waitFor(() =>
      expect(mockDownloadAttachment).toHaveBeenCalledWith(last),
    );
    expect(mockDownloadAttachment.mock.calls.map(([item]) => item)).toEqual([
      article,
      last,
    ]);
  });

  it('ignores a click on a blocked attachment and starts no canvas or download', async () => {
    mockUploaded = [
      makeAttachment('blocked.png', {
        type: AttachmentType.Image,
        contentType: 'image/png',
        url: 'https://evil.example/blocked.png',
        isPreviewBlocked: true,
      }),
    ];
    renderWithPolicy(() => false);

    await userEvent.click(
      screen.getByRole('button', { name: 'Open blocked.png' }),
    );

    expect(mockOpenAttachmentCanvas).not.toHaveBeenCalled();
    expect(mockHandleAttachmentClick).not.toHaveBeenCalled();
  });
});
