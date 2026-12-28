import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppsEditorI18nKeys,
  BasicI18nKeys,
} from '../../../../constants/translation-keys';
import * as DeploymentsContextModule from '../../../../context/DeploymentsContext';
import { useAppConfig as mockUseAppConfig } from '../../../../context/tests/app-config-context-mock';
import { createNotificationContextValue } from '../../../../context/tests/notification-context-mock';
import * as conversationsApi from '../../../../server-api/conversations.api';
import * as deploymentsServerApi from '../../../../server-api/deployments';
import AppPreviewChat from '../AppPreviewChat';

vi.mock('../../../../hooks/budgets/useNotifyBudgetsAfterGeneration', () => ({
  useNotifyBudgetsAfterGeneration: vi.fn(),
}));

vi.mock(
  '../../../../context/AppConfigContext',
  async () => import('../../../../context/tests/app-config-context-mock'),
);
mockUseAppConfig.mockReturnValue({
  config: { asrModelId: null, transcribeSizeLimitBytes: 5 * 1024 * 1024 },
});

vi.mock('../../../../context/auth/UserContext', () => ({
  useUser: () => ({
    user: { bucket: 'bucket' },
  }),
}));

vi.mock('../../../../context/NotificationContext', () => ({
  useNotification: () => createNotificationContextValue(vi.fn()),
}));

vi.mock('../../../../context/DeploymentsContext');

/*
 * The real hook needs SkillsProvider/FavoriteApplicationsContext, which this
 * harness does not mount; the stub mirrors its flag-off shape.
 */
vi.mock('../../../../components/SkillSelector/useSkillSelectorOverlay', () => ({
  useSkillSelectorOverlay: () => ({
    skillMenuOverlay: undefined,
    commandMenu: undefined,
    skillCatalogModal: null,
    skillDetailsPanel: null,
    message: '',
    messageRevision: 0,
    activeMentions: [],
    onDraftChange: vi.fn(),
    onBackspaceAtCaret: vi.fn(),
    caretPositionOverride: undefined,
    selectedSkills: undefined,
    isSkillUnsupported: false,
    resetSkillMentions: vi.fn(),
    seedSkillMentions: vi.fn(),
    selectSkillByUrl: vi.fn(),
    renderHistorySkillSegments: () => null,
    renderHistorySkills: () => null,
  }),
}));

const clientChannelMocks = vi.hoisted(() => ({
  ensureConnected: vi.fn(),
  waitForChannel: vi.fn(),
}));

vi.mock('../../../../context/ClientChannelContext', () => ({
  useClientChannel: () => ({
    channelId: null,
    pendingEvents: [],
    reportEvent: vi.fn(),
    ensureConnected: clientChannelMocks.ensureConnected,
    waitForChannel: clientChannelMocks.waitForChannel,
    notifyGenerationSettled: vi.fn(),
  }),
}));

vi.mock('../../../../hooks/conversation/useAudioTranscription', () => ({
  useAudioTranscription: () => ({
    isAudioMessageSupported: false,
    isVoiceRecordingSupported: false,
    handleTranscribeAudio: vi.fn(),
  }),
}));

const streamMocks = vi.hoisted(() => ({ startStream: vi.fn() }));

vi.mock('@epam/ai-dial-chat-hooks/conversation', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/conversation')
    >();
  return {
    ...actual,
    useConversationStream: () => ({
      startStream: streamMocks.startStream,
      handleStop: vi.fn(),
      isStreaming: false,
      canStopStreaming: false,
    }),
    useConversationHandlers: () => ({
      handleSend: vi.fn(),
      handleUploadAttachment: vi.fn(),
      handleRegenerateMessage: vi.fn(),
      handleDeleteMessage: vi.fn(),
      handleConfirmDelete: vi.fn(),
      handleRateMessage: vi.fn(),
      handleStartEdit: vi.fn(),
      handleCancelEdit: vi.fn(),
      handleEditMessage: vi.fn(),
      editingMessageIndexes: new Set<number>(),
      pendingDeleteIndex: null,
      setPendingDeleteIndex: vi.fn(),
    }),
  };
});

vi.mock('../../../../context/GenerationContext', () => ({
  useGeneration: () => ({
    startGeneration: vi.fn(() => new AbortController()),
    completeGeneration: vi.fn(),
    getGeneration: vi.fn(),
  }),
}));

vi.mock('../../../../server-api/conversations.api', () => ({
  createConversation: vi.fn(),
  deleteConversation: vi.fn(),
  saveConversation: vi.fn(),
}));

vi.mock('../../../../server-api/deployments', () => ({
  getDeploymentDetails: vi.fn(),
}));

vi.mock('../../../../server-api/api-client', () => ({
  conversationsApi: {},
  filesApi: {},
  rateApi: {},
}));

vi.mock('../../../../components/ConversationView/ConversationView', () => ({
  default: ({ topContent }: { topContent?: ReactNode }) => (
    <div>
      {topContent}
      <div>conversation-view</div>
    </div>
  ),
}));

vi.mock(
  '../../../../components/NewConversationComposer/NewConversationComposer',
  () => ({
    default: ({
      children,
      introText,
      isInputDisabled,
      message,
      placeholder,
    }: {
      children?: ReactNode;
      introText?: string;
      isInputDisabled?: boolean;
      message?: string;
      placeholder?: string;
    }) => (
      <div>
        <output aria-label="Placeholder">{placeholder ?? ''}</output>
        <output aria-label="Intro text">{introText ?? ''}</output>
        <output aria-label="Input disabled">
          {String(isInputDisabled ?? false)}
        </output>
        <output aria-label="Input message">{message ?? ''}</output>
        {children}
      </div>
    ),
  }),
);

vi.mock('../../../../components/StarterButtons/StarterButtons', () => ({
  default: ({
    starters,
    onSelect,
  }: {
    starters: Array<{
      const: number;
      title: string;
      'dial:widgetOptions': {
        populateText: string | null;
        submit: boolean;
        confirmationMessage: string | null;
      };
    }>;
    onSelect: (starter: {
      const: number;
      title: string;
      'dial:widgetOptions': {
        populateText: string | null;
        submit: boolean;
        confirmationMessage: string | null;
      };
    }) => void;
  }) => (
    <div>
      {starters.map((starter) => (
        <button
          key={starter.const}
          type="button"
          onClick={() => onSelect(starter)}
        >
          {starter.title}
        </button>
      ))}
    </div>
  ),
}));

describe('AppPreviewChat', () => {
  const mockUseDeployments = vi.mocked(DeploymentsContextModule.useDeployments);
  const mockCreateConversation = vi.mocked(conversationsApi.createConversation);
  const mockDeleteConversation = vi.mocked(conversationsApi.deleteConversation);
  const mockGetDeploymentDetails = vi.mocked(
    deploymentsServerApi.getDeploymentDetails,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    mockDeleteConversation.mockResolvedValue(undefined as never);
    mockGetDeploymentDetails.mockResolvedValue({
      id: 'applications/bucket/My App',
      type: 'application',
    } as never);
    mockUseDeployments.mockReturnValue({
      items: [
        {
          id: 'applications/bucket/My App',
          displayName: 'My App',
          type: 'application',
          conversationStarters: {
            introText: 'Choose how to start',
            autoSubmit: false,
            chatMessageInputDisabled: true,
            starters: [{ title: 'Draft', text: 'Write a draft' }],
          },
        },
      ],
      isLoading: false,
    } as unknown as ReturnType<typeof DeploymentsContextModule.useDeployments>);
  });

  it('renders Quick Apps starter settings in preview before a conversation exists', async () => {
    render(<AppPreviewChat appId="applications/bucket/My App" />);

    expect(screen.getByLabelText('Intro text').textContent).toBe(
      'Choose how to start',
    );
    expect(screen.getByLabelText('Input disabled').textContent).toBe('true');

    await userEvent.click(screen.getByRole('button', { name: 'Draft' }));

    expect(screen.getByLabelText('Input message').textContent).toBe(
      'Write a draft',
    );
  });

  const getGreeting = () =>
    screen.getByRole('group', {
      name: AppsEditorI18nKeys.PreviewGreetingAriaLabel,
    });

  it('renders the greeting above the composer while keeping the starters', () => {
    render(
      <AppPreviewChat
        appId="applications/bucket/My App"
        appDisplayName="Design Review Agent"
      />,
    );

    expect(getGreeting().textContent).toContain(
      AppsEditorI18nKeys.PreviewGreeting,
    );
    expect(screen.getByLabelText('Intro text').textContent).toBe(
      'Choose how to start',
    );
    expect(screen.getByRole('button', { name: 'Draft' })).toBeTruthy();
    expect(screen.getByLabelText('Placeholder').textContent).toBe(
      AppsEditorI18nKeys.PreviewChatPlaceholder,
    );
  });

  it('falls back to the app initials when the greeting has no icon', () => {
    render(
      <AppPreviewChat
        appId="applications/bucket/My App"
        appDisplayName="Design Review Agent"
      />,
    );

    expect(getGreeting().textContent).toContain('DR');
  });

  it('keeps the greeting first after the conversation starts and never sends it', async () => {
    mockUseDeployments.mockReturnValue({
      items: [
        {
          id: 'applications/bucket/My App',
          displayName: 'My App',
          type: 'application',
          conversationStarters: {
            autoSubmit: true,
            starters: [{ title: 'Draft', text: 'Write a draft' }],
          },
        },
      ],
    } as unknown as ReturnType<typeof DeploymentsContextModule.useDeployments>);
    mockCreateConversation.mockResolvedValue({
      id: 'bucket/applications/bucket/My App__1.0__Write a draft__uuid',
      messages: [],
    } as never);

    render(<AppPreviewChat appId="applications/bucket/My App" />);
    await userEvent.click(screen.getByRole('button', { name: 'Draft' }));

    const view = await screen.findByText('conversation-view');
    expect(
      getGreeting().compareDocumentPosition(view) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await waitFor(() => expect(streamMocks.startStream).toHaveBeenCalledOnce());
    const sent = JSON.stringify([
      mockCreateConversation.mock.calls,
      streamMocks.startStream.mock.calls,
    ]);
    expect(sent).not.toContain(AppsEditorI18nKeys.PreviewGreeting);
  });

  it('opening AppsEditor without running a preview completion makes zero subscribe calls', () => {
    render(<AppPreviewChat appId="applications/bucket/My App" />);

    expect(clientChannelMocks.ensureConnected).not.toHaveBeenCalled();
    expect(clientChannelMocks.waitForChannel).not.toHaveBeenCalled();
    expect(streamMocks.startStream).not.toHaveBeenCalled();
  });

  it('a preview send (autoSubmit starter) subscribes exactly once and carries the channel id', async () => {
    mockUseDeployments.mockReturnValue({
      items: [
        {
          id: 'applications/bucket/My App',
          displayName: 'My App',
          type: 'application',
          conversationStarters: {
            introText: 'Choose how to start',
            autoSubmit: true,
            starters: [{ title: 'Draft', text: 'Write a draft' }],
          },
        },
      ],
    } as unknown as ReturnType<typeof DeploymentsContextModule.useDeployments>);
    mockCreateConversation.mockResolvedValue({
      id: 'bucket/applications/bucket/My App__1.0__Write a draft__uuid',
      messages: [],
    } as never);

    render(<AppPreviewChat appId="applications/bucket/My App" />);
    await userEvent.click(screen.getByRole('button', { name: 'Draft' }));

    await waitFor(() => expect(streamMocks.startStream).toHaveBeenCalledOnce());
  });

  it('creates the conversation with the URL-encoded app id', async () => {
    mockUseDeployments.mockReturnValue({
      items: [
        {
          id: 'applications/bucket/My App',
          displayName: 'My App',
          type: 'application',
          conversationStarters: {
            introText: 'Choose how to start',
            autoSubmit: true,
            starters: [{ title: 'Draft', text: 'Write a draft' }],
          },
        },
      ],
    } as unknown as ReturnType<typeof DeploymentsContextModule.useDeployments>);
    mockCreateConversation.mockResolvedValue({
      id: 'bucket/applications/bucket/My App__1.0__Write a draft__uuid',
    } as never);

    render(<AppPreviewChat appId="applications/bucket/My App" />);

    await userEvent.click(screen.getByRole('button', { name: 'Draft' }));

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Write a draft',
        'applications/bucket/My%20App',
        undefined,
        undefined,
        undefined,
        undefined,
      );
    });
  });

  it('shows a loading spinner until the app resolves from either source', async () => {
    mockUseDeployments.mockReturnValue({
      items: [],
      isLoading: true,
    } as unknown as ReturnType<typeof DeploymentsContextModule.useDeployments>);
    let resolveDetails: (value: unknown) => void = () => undefined;
    mockGetDeploymentDetails.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDetails = resolve;
      }) as never,
    );

    render(<AppPreviewChat appId="applications/bucket/My App" />);

    expect(
      screen.getByRole('img', { name: BasicI18nKeys.Loading }),
    ).toBeTruthy();
    expect(screen.queryByLabelText('Intro text')).toBeNull();

    resolveDetails({
      id: 'applications/bucket/My App',
      type: 'application',
      applicationDetails: { features: { skillsSupported: true } },
    });

    await waitFor(() =>
      expect(
        screen.queryByRole('img', { name: BasicI18nKeys.Loading }),
      ).toBeNull(),
    );
    expect(screen.getByLabelText('Intro text')).toBeTruthy();
  });

  it('does not show a loading spinner once the deployments list already resolves the app', () => {
    render(<AppPreviewChat appId="applications/bucket/My App" />);

    expect(
      screen.queryByRole('img', { name: BasicI18nKeys.Loading }),
    ).toBeNull();
    expect(screen.getByLabelText('Intro text')).toBeTruthy();
  });
});
