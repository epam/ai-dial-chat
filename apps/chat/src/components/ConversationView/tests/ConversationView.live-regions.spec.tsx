import { AttachmentCanvasProvider } from '@epam/ai-dial-attachment-canvas';
import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { MessageRole, type Conversation } from '@epam/ai-dial-chat-shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type ComponentProps } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ChatI18nKeys,
  ConversationI18nKeys,
} from '../../../constants/translation-keys';
import ConversationView from '../ConversationView';

const mocks = vi.hoisted(() => ({
  items: [
    {
      id: 'model',
      displayName: 'Model',
      type: 'model',
      inputAttachmentTypes: [] as string[],
      features: { skillsSupported: false },
      isHidden: false,
    },
  ] as DeploymentItemDto[],
  selectedItemId: 'model',
  overlayOptions: vi.fn(),
  messageProps: vi.fn(),
  isMobile: false,
}));

vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({
    items: mocks.items,
    selectedItemId: mocks.selectedItemId,
    schemas: [],
    setSelectedItemId: vi.fn(),
    selectedDeploymentConfiguration: null,
    toolsets: [],
    isLoading: false,
  }),
}));
vi.mock('../../../context/AppConfigContext', () => ({
  useAppConfig: () => ({ config: { maxAttachmentFileSizeBytes: 10000 } }),
  useFeatureFlag: () => false,
}));
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { sub: 'alice', bucket: 'bucket' } }),
}));
vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => ({
    showErrorNotification: vi.fn(),
    showSuccessNotification: vi.fn(),
  }),
}));
vi.mock('../../../context/ConversationPanelContext', () => ({
  useConversationPanel: () => ({ closePanel: vi.fn() }),
}));
vi.mock('../../../context/SourcesSidebarContext', () => ({
  useSourcesSidebar: () => ({ handleClose: vi.fn() }),
}));
vi.mock('../../../hooks/useUiFeature', () => ({
  useUiFeature: () => false,
}));
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: () => mocks.isMobile,
}));
vi.mock(
  '../../../hooks/keyboard-shortcut/useKeyboardShortcutPreference',
  () => ({ useKeyboardShortcutPreference: () => ({ preference: 'enter' }) }),
);
vi.mock('../../../hooks/attachment/useAttachmentCanvasResolvers', () => ({
  useAttachmentCanvasResolvers: () => ({ resolvers: {}, options: {} }),
}));
vi.mock('../../../hooks/attachment/useMcpAppHostAdapter', () => ({
  useMcpAppHostAdapter: () => ({}),
}));
vi.mock('../../../server-api/mcp-apps', () => ({ mcpAppsApiClient: {} }));
vi.mock('@epam/ai-dial-chat-hooks/mcp-apps', () => ({
  useMcpAppTools: () => [],
  useOpenMcpAppCanvas: () => ({ openMcpAppCanvas: vi.fn() }),
}));
vi.mock('@epam/ai-dial-attachment-canvas', async (original) => ({
  ...(await original<object>()),
  useAttachmentCanvas: () => ({ openCanvas: vi.fn() }),
  useOpenAttachmentCanvas: () => ({ openAttachmentCanvas: vi.fn() }),
}));
vi.mock('@epam/ai-dial-chat-hooks/scroll-anchoring', () => ({
  useConversationScroll: () => ({ setMessageRef: vi.fn(), armAnchor: vi.fn() }),
}));
vi.mock('../../DeploymentSelector/useDeploymentSelectorOverlay', () => ({
  useDeploymentSelectorOverlay: (options: unknown) => {
    mocks.overlayOptions(options);
    return {};
  },
}));
vi.mock('../../PromptSelector/usePromptSelectorOverlay', () => ({
  usePromptSelectorOverlay: () => ({}),
}));
vi.mock('../../SkillSelector/useSkillSelectorOverlay', () => ({
  useSkillSelectorOverlay: () => ({
    message: '',
    messageRevision: 0,
    selectedSkills: undefined,
    seedSkillMentions: vi.fn(),
    resetSkillMentions: vi.fn(),
    onDraftChange: vi.fn(),
  }),
}));
vi.mock('../../FooterMessage/FooterMessage', () => ({ default: () => null }));
vi.mock('../../UsageLimitsControl/UsageLimitsControl', () => ({
  default: () => null,
}));
vi.mock('../../UsageLimitBanner/UsageLimitBanner', () => ({
  default: () => null,
}));
vi.mock('../ConversationMessageItem', () => ({
  default: (props: unknown) => {
    mocks.messageProps(props);
    return null;
  },
}));

const conversation = {
  id: 'bucket/a',
  name: 'A',
  messages: [],
  model: { id: 'model' },
} as unknown as Conversation;

type ViewProps = ComponentProps<typeof ConversationView>;

const defaults = {
  messages: [],
  conversation,
  onConversationChange: vi.fn(),
  placeholder: 'Draft',
  initialModelId: 'model',
  stoppedGeneratingText: 'Stopped',
  onSend: vi.fn(),
};

const renderView = (props: Partial<ViewProps> = {}) => {
  const view = render(<ConversationView {...defaults} {...props} />, {
    wrapper: AttachmentCanvasProvider,
  });
  const rerenderWith = (next: Partial<ViewProps>) =>
    view.rerender(<ConversationView {...defaults} {...next} />);
  return { ...view, rerenderWith };
};

const findStatus = (text: string) =>
  screen.getAllByRole('status').find((node) => node.textContent === text);

describe('ConversationView live regions', () => {
  beforeEach(() => {
    mocks.isMobile = false;
    mocks.selectedItemId = 'model';
    mocks.overlayOptions.mockClear();
    mocks.items = [{ ...mocks.items[0], isHidden: false }];
  });

  it('keeps the model-unavailable status mounted and fills it once the selected model becomes hidden', () => {
    const { rerenderWith } = renderView();
    const statusesBefore = screen.getAllByRole('status');
    expect(
      screen.queryByText(ConversationI18nKeys.ModelUnavailableNotice),
    ).toBeNull();

    mocks.items = [{ ...mocks.items[0], isHidden: true }];
    rerenderWith({ conversation: { ...conversation } });

    const notice = findStatus(ConversationI18nKeys.ModelUnavailableNotice);
    expect(notice).toBeTruthy();
    expect(statusesBefore).toContain(notice);
  });

  it('keeps the reload status mounted and fills it when the reload error appears', () => {
    const onRetryConversationReload = vi.fn().mockResolvedValue(undefined);
    const expected = `${ChatI18nKeys.ConversationReloadErrorTitle} ${ChatI18nKeys.ConversationReloadError}`;
    const { rerenderWith } = renderView({ onRetryConversationReload });
    const statusesBefore = screen.getAllByRole('status');
    expect(findStatus(expected)).toBeUndefined();

    rerenderWith({
      onRetryConversationReload,
      hasConversationReloadError: true,
    });

    const announcement = findStatus(expected);
    expect(announcement).toBeTruthy();
    expect(statusesBefore).toContain(announcement);
    expect(
      screen.getByRole('button', {
        name: ChatI18nKeys.RetryConversationReload,
      }),
    ).toBeTruthy();
  });
});

describe('ConversationView project deployment selection', () => {
  beforeEach(() => {
    mocks.isMobile = false;
    mocks.messageProps.mockClear();
    mocks.overlayOptions.mockClear();
    mocks.selectedItemId = 'model';
    mocks.items = [
      { id: 'model', displayName: 'Model', type: 'model' },
      {
        id: 'quick-app',
        displayName: 'Quick App',
        type: 'application',
        applicationTypeSchemaId: 'schemas/quickapps2',
      },
      { id: 'custom-app', displayName: 'Custom App', type: 'application' },
    ];
  });

  it('filters the picker of a project chat opened from the sidebar and clears the filter for a regular chat', async () => {
    const { rerenderWith } = renderView({
      conversation: {
        ...conversation,
        id: 'projects/bucket/q4/.conversations/chat',
      },
    });
    await screen.findByRole('textbox');
    const filter = mocks.overlayOptions.mock.lastCall?.[0]?.deploymentFilter;
    expect(filter?.(mocks.items[0])).toBe(true);
    expect(filter?.(mocks.items[1])).toBe(true);
    expect(filter?.(mocks.items[2])).toBe(false);

    rerenderWith({ conversation });

    expect(
      mocks.overlayOptions.mock.lastCall?.[0]?.deploymentFilter,
    ).toBeUndefined();
  });

  it('uses the project route id when the stored body id lacks the projects prefix', async () => {
    renderView({
      conversation: { ...conversation, id: 'bucket/q4/.conversations/chat' },
      routeConversationId: 'projects/bucket/q4/.conversations/chat',
    });
    await screen.findByRole('textbox');
    const filter = mocks.overlayOptions.mock.lastCall?.[0]?.deploymentFilter;
    expect(filter?.(mocks.items[2])).toBe(false);
  });

  it('blocks sending with an incompatible application in a project chat', async () => {
    mocks.selectedItemId = 'custom-app';
    renderView({
      conversation: {
        ...conversation,
        id: 'projects/bucket/q4/.conversations/chat',
      },
    });
    fireEvent.change(await screen.findByRole('textbox'), {
      target: { value: 'Continue the project' },
    });
    expect(
      screen
        .getByRole('button', { name: ChatI18nKeys.SendMessage })
        .getAttribute('aria-disabled'),
    ).toBe('true');
    expect(
      findStatus(ConversationI18nKeys.ProjectModelUnavailableNotice),
    ).toBeTruthy();
  });

  it('announces an incompatible project selection through the existing status region', () => {
    const projectConversation = {
      ...conversation,
      id: 'projects/bucket/q4/.conversations/chat',
    };
    const { rerenderWith } = renderView({ conversation: projectConversation });
    const statuses = screen.getAllByRole('status');
    mocks.selectedItemId = 'custom-app';
    rerenderWith({ conversation: { ...projectConversation } });
    const notice = findStatus(
      ConversationI18nKeys.ProjectModelUnavailableNotice,
    );
    expect(notice).toBeTruthy();
    expect(statuses).toContain(notice);
    rerenderWith({ conversation });
    expect(
      findStatus(ConversationI18nKeys.ProjectModelUnavailableNotice),
    ).toBeUndefined();
  });

  it.each([false, true])(
    'disables all message-generation actions for an incompatible selection and restores them for regular chats, mobile=%s',
    async (isMobile) => {
      mocks.isMobile = isMobile;
      mocks.selectedItemId = 'custom-app';
      const messages = [
        {
          role: MessageRole.User,
          content: 'Question',
          timestamp: '2026-12-22',
        },
        {
          role: MessageRole.Assistant,
          content: 'Answer',
          timestamp: '2026-12-22',
        },
      ];
      const callbacks = {
        onRegenerateMessage: vi.fn(),
        onStartEdit: vi.fn(),
        onEditMessage: vi.fn(),
        onSelectStarter: vi.fn(),
        onVisualizerSendMessage: vi.fn(),
        onDeleteMessage: vi.fn(),
      };
      const { rerenderWith } = renderView({
        conversation: {
          ...conversation,
          id: 'projects/bucket/q4/.conversations/chat',
        },
        messages,
        ...callbacks,
      });

      await waitFor(() => expect(mocks.messageProps).toHaveBeenCalled());
      expect(mocks.messageProps.mock.lastCall?.[0]).toEqual(
        expect.objectContaining({
          onRegenerateMessage: undefined,
          onStartEdit: undefined,
          onEditMessage: undefined,
          onSelectStarter: undefined,
          onVisualizerSendMessage: undefined,
          isStarterSelectionDisabled: true,
          onDeleteMessage: callbacks.onDeleteMessage,
        }),
      );

      rerenderWith({ conversation, messages, ...callbacks });

      await waitFor(() =>
        expect(mocks.messageProps.mock.lastCall?.[0]).toEqual(
          expect.objectContaining({
            onRegenerateMessage: expect.any(Function),
            onStartEdit: expect.any(Function),
            onEditMessage: expect.any(Function),
            onSelectStarter: callbacks.onSelectStarter,
            onVisualizerSendMessage: callbacks.onVisualizerSendMessage,
            isStarterSelectionDisabled: false,
          }),
        ),
      );
    },
  );
});
