import { AttachmentCanvasProvider } from '@epam/ai-dial-attachment-canvas';
import * as chatHooksModuleConversation from '@epam/ai-dial-chat-hooks/conversation';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type Context, type ReactNode, useEffect, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as UserContextModule from '../../../context/auth/UserContext';
import {
  DeploymentsProvider,
  useDeployments,
} from '../../../context/DeploymentsContext';
import * as NotificationContextModule from '../../../context/NotificationContext';
import * as OverlayContextMock from '../../../context/overlay/OverlayContext';
import { useAppConfig as mockUseAppConfig } from '../../../context/tests/app-config-context-mock';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import * as KeyboardShortcutModule from '../../../hooks/keyboard-shortcut/useKeyboardShortcutPreference';
import { useOverlayPendingModel } from '../../../hooks/overlay/useOverlayPendingModel';
import * as apiClient from '../../../server-api/api-client';
import * as applicationSchemasApi from '../../../server-api/application-schemas';
import * as conversationsApi from '../../../server-api/conversations.api';
import * as deploymentConfigurationApi from '../../../server-api/deployments';
import * as deploymentsApi from '../../../server-api/deployments.api';
import * as toolsetsApi from '../../../server-api/toolsets';
import { AuthStatus } from '../../../types/auth-status';
import ConversationRoute from '../ConversationRoute';

/*
 * Reproduces [#8150](https://github.com/epam/ai-dial-chat/issues/8150) Case 3 end to end against the real
 * DeploymentsContext (only the server-api boundary is mocked), instead of
 * mocking useDeployments away as ConversationRoute.spec.tsx does — this is
 * the only way to exercise the actual clobbering bug between
 * restoreSelectedItemId (conversation viewing) and the New Chat screen.
 */

const contextMocks = vi.hoisted(() => ({
  defaultDeploymentId: null as string | null,
  selectedDeploymentId: null as string | null,
  setSelectedDeployment: vi.fn(),
}));

vi.mock('../../../context/ThemeContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../context/ThemeContext')>()),
  useTheme: () => ({ currentThemeWelcomeIconUrl: undefined }),
}));
vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-attachment-canvas')>();
  return {
    ...actual,
    useOpenAttachmentCanvas: () => ({ openAttachmentCanvas: vi.fn() }),
  };
});

vi.mock('../../../hooks/attachment/useAttachmentCanvasResolvers', () => ({
  useAttachmentCanvasResolvers: () => ({ resolvers: {}, options: {} }),
}));
vi.mock(
  '../../../components/DeploymentSelector/useDeploymentSelectorOverlay',
  () => ({
    useDeploymentSelectorOverlay: () => ({
      renderOverlay: vi.fn(),
      catalogModal: null,
    }),
  }),
);
vi.mock('../../../components/PromptSelector/usePromptSelectorOverlay', () => ({
  usePromptSelectorOverlay: () => ({
    renderOverlay: vi.fn(),
    promptCatalogModal: null,
    parametersPopup: null,
  }),
}));
/*
 * The real hook needs SkillsProvider/FavoriteApplicationsContext, which this
 * harness does not mount; the stub mirrors its flag-off shape.
 */
vi.mock('../../../components/SkillSelector/useSkillSelectorOverlay', () => ({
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
vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
mockUseAppConfig.mockImplementation(() => ({
  status: 'ready',
  features: {},
  config: {
    asrModelId: null,
    transcribeSizeLimitBytes: 5 * 1024 * 1024,
    defaultDeploymentId: contextMocks.defaultDeploymentId,
  },
}));
vi.mock('../../../context/UserConfigContext', () => ({
  useUserConfig: () => ({
    selectedDeploymentId: contextMocks.selectedDeploymentId,
    setSelectedDeployment: contextMocks.setSelectedDeployment,
  }),
}));
vi.mock('../../../context/IsolatedModelViewContext', () => ({
  useIsolatedModelView: () => ({
    isActive: false,
    isNotFound: false,
    resolvedDeploymentId: null,
  }),
}));
vi.mock(
  '../../../context/SkillsContext',
  async () => import('../../../context/tests/skills-context-mock'),
);
vi.mock('../../../context/ConversationsContext', () => ({
  useConversations: () => ({ refreshConversations: vi.fn() }),
}));
vi.mock('../../../context/auth/UserContext');
vi.mock('../../../context/NotificationContext');
/* Non-overlay tests render without a provider, so the context stays undefined. */
vi.mock('../../../context/overlay/OverlayContext', async () => {
  const { createContext, useContext } = await import('react');
  const _OverlayTestCtx = createContext<unknown>(undefined);
  return {
    useOptionalOverlay: () => useContext(_OverlayTestCtx),
    _OverlayTestCtx,
  };
});
vi.mock('../../../hooks/keyboard-shortcut/useKeyboardShortcutPreference');
vi.mock('../../../hooks/useUiFeature', async () => {
  const { DEFAULT_ENABLED_UI_FEATURES } =
    await import('../../../constants/ui-features');
  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useUiFeature: (feature: any) => DEFAULT_ENABLED_UI_FEATURES.has(feature),
  };
});
vi.mock('../../../server-api/deployments.api');
vi.mock('../../../server-api/application-schemas');
vi.mock('../../../server-api/toolsets');
vi.mock('../../../server-api/deployments');
vi.mock('../../../server-api/conversations.api');
vi.mock('../../../server-api/api-client', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../server-api/api-client')>();
  return { ...actual, filesApi: { ...actual.filesApi, uploadFile: vi.fn() } };
});
vi.mock('@epam/ai-dial-chat-hooks/conversation', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/conversation')
    >();
  return {
    ...actual,
    attachmentsToDtos: vi.fn(),
    useToolsMenu: vi.fn(),
  };
});
vi.mock('../../../components/StarterButtons/StarterButtons', () => ({
  default: () => <div />,
}));
vi.mock('@epam/ai-dial-conversation-input', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-conversation-input')>();
  return {
    ...actual,
    ConversationInput: ({
      onSend,
      selectedDeploymentId,
    }: {
      onSend?: (msg: string, att: never[]) => Promise<void> | void;
      selectedDeploymentId?: string | null;
    }) => (
      <div>
        <output aria-label="Selected deployment">
          {selectedDeploymentId ?? 'null'}
        </output>
        <button
          type="button"
          onClick={() => {
            Promise.resolve(onSend?.('Hello', [])).catch((_err: unknown) => {
              // intentional: test mock swallows rejection to avoid unhandled promise
            });
          }}
        >
          Send
        </button>
      </div>
    ),
  };
});

interface OverlayTestValue {
  pendingModelId: string | null;
  modelId: string | null;
  clearPendingModelId: () => void;
  notifyConversationLoaded: () => void;
}

const OverlayTestCtx = (
  OverlayContextMock as unknown as {
    _OverlayTestCtx: Context<OverlayTestValue | undefined>;
  }
)._OverlayTestCtx;

const opusDeployment = {
  id: 'opus',
  displayName: 'Opus',
  type: 'model' as const,
};
const sigmaDeployment = {
  id: 'sigma',
  displayName: 'Sigma',
  type: 'model' as const,
};
const whisperDeployment = {
  id: 'whisper',
  displayName: 'Whisper',
  type: 'model' as const,
};

/*
 * Simulates what apps/chat/src/pages/Conversation/Conversation.tsx's
 * loadConversation does when opening an existing conversation: it reflects
 * that conversation's last-used model without persisting the choice.
 */
const ConversationViewStub = () => {
  const { restoreSelectedItemId } = useDeployments();
  useEffect(() => {
    restoreSelectedItemId(whisperDeployment.id);
  }, [restoreSelectedItemId]);
  return <div>Viewing conversation</div>;
};

const Harness = () => {
  const [view, setView] = useState<'new-chat' | 'conversation'>('new-chat');
  return (
    <>
      <button type="button" onClick={() => setView('conversation')}>
        Open other conversation
      </button>
      <button type="button" onClick={() => setView('new-chat')}>
        New chat
      </button>
      {view === 'conversation' ? (
        <ConversationViewStub />
      ) : (
        <ConversationRoute />
      )}
    </>
  );
};

/* Mirrors OverlayProvider's SET_OVERLAY_OPTIONS state: modelId stays, pendingModelId clears. */
const OverlayStub = ({
  modelId,
  children,
}: {
  modelId: string;
  children: ReactNode;
}) => {
  const [pendingModelId, setPendingModelId] = useState<string | null>(modelId);
  return (
    <OverlayTestCtx.Provider
      value={{
        pendingModelId,
        modelId,
        clearPendingModelId: () => setPendingModelId(null),
        notifyConversationLoaded: vi.fn(),
      }}
    >
      <output aria-label="Pending overlay model">
        {pendingModelId ?? 'null'}
      </output>
      {children}
    </OverlayTestCtx.Provider>
  );
};

/* Stands in for app.tsx, which mounts the hook below DeploymentsProvider. */
const OverlayPendingModelApplier = () => {
  useOverlayPendingModel();
  return null;
};

const renderOverlayHarness = (modelId: string) =>
  render(
    <MemoryRouter>
      <OverlayStub modelId={modelId}>
        <DeploymentsProvider>
          <OverlayPendingModelApplier />
          <Harness />
        </DeploymentsProvider>
      </OverlayStub>
    </MemoryRouter>,
    { wrapper: AttachmentCanvasProvider },
  );

const renderHarness = () =>
  render(
    <MemoryRouter>
      <DeploymentsProvider>
        <Harness />
      </DeploymentsProvider>
    </MemoryRouter>,
    { wrapper: AttachmentCanvasProvider },
  );

describe('ConversationRoute — new chat model inheritance (issue #8150 Case 3)', () => {
  const mockGetDeployments = vi.mocked(deploymentsApi.getDeployments);
  const mockGetApplicationSchemas = vi.mocked(
    applicationSchemasApi.getApplicationSchemas,
  );
  const mockListToolsets = vi.mocked(toolsetsApi.listToolsets);
  const mockGetDeploymentConfiguration = vi.mocked(
    deploymentConfigurationApi.getDeploymentConfiguration,
  );
  const mockUseUser = vi.mocked(UserContextModule.useUser);
  const mockUseNotification = vi.mocked(
    NotificationContextModule.useNotification,
  );
  const mockUseKeyboardShortcutPreference = vi.mocked(
    KeyboardShortcutModule.useKeyboardShortcutPreference,
  );
  const mockUseToolsMenu = vi.mocked(chatHooksModuleConversation.useToolsMenu);
  const mockCreateConversation = vi.mocked(conversationsApi.createConversation);
  const mockSaveConversation = vi.mocked(conversationsApi.saveConversation);
  const mockAttachmentsToDtos = vi.mocked(
    chatHooksModuleConversation.attachmentsToDtos,
  );
  const mockUploadFile = vi.mocked(apiClient.filesApi.uploadFile);

  beforeEach(() => {
    vi.clearAllMocks();
    contextMocks.defaultDeploymentId = null;
    contextMocks.selectedDeploymentId = opusDeployment.id;
    contextMocks.setSelectedDeployment.mockResolvedValue(undefined);
    mockGetDeployments.mockResolvedValue({
      deployments: [opusDeployment, whisperDeployment],
    });
    mockGetApplicationSchemas.mockResolvedValue({ schemas: [] });
    mockListToolsets.mockResolvedValue({ data: [] });
    mockGetDeploymentConfiguration.mockRejectedValue(
      new Error('No configuration'),
    );
    mockUseUser.mockReturnValue({
      user: {
        sub: 'u1',
        providerId: 'p1',
        claims: {},
        bucket: 'user-bucket',
        isAdmin: false,
      },
      status: AuthStatus.Authenticated,
      refresh: vi.fn(),
      reset: vi.fn(),
    });
    mockUseNotification.mockReturnValue(
      createNotificationContextValue(vi.fn()),
    );
    mockUseKeyboardShortcutPreference.mockReturnValue({
      preference: 'enter' as never,
      setPreference: vi.fn(),
    });
    mockUseToolsMenu.mockReturnValue({
      toolsMenuItems: [],
      onToolToggle: vi.fn(),
      toolConfigurationValue: {},
      restoreToolConfiguration: vi.fn(),
    });
    mockCreateConversation.mockResolvedValue({
      id: 'bucket/path__Hello',
    } as never);
    mockSaveConversation.mockResolvedValue(undefined as never);
    mockAttachmentsToDtos.mockReturnValue(undefined);
    mockUploadFile.mockResolvedValue({ url: 'https://example.com/file.pdf' });
  });

  it('uses the persisted preference for the next new chat instead of a previously viewed conversation model', async () => {
    renderHarness();

    await waitFor(() => {
      expect(screen.getByLabelText('Selected deployment').textContent).toBe(
        opusDeployment.id,
      );
    });

    await userEvent.click(screen.getByText('Open other conversation'));
    expect(screen.getByText('Viewing conversation')).toBeTruthy();

    await userEvent.click(screen.getByText('New chat'));

    await waitFor(() => {
      expect(screen.getByLabelText('Selected deployment').textContent).toBe(
        opusDeployment.id,
      );
    });

    const sendButton = await screen.findByRole('button', { name: 'Send' });
    await act(async () => {
      sendButton.click();
    });

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Hello',
        opusDeployment.id,
        undefined,
        undefined,
        undefined,
        undefined,
      );
    });
    expect(mockCreateConversation).not.toHaveBeenCalledWith(
      expect.anything(),
      whisperDeployment.id,
      expect.anything(),
      expect.anything(),
    );
  });

  /*
   * UAT regression: the overlay host's modelId used to be applied and then
   * immediately replaced, because clearing pendingModelId re-ran
   * ConversationRoute's restoreDefaultSelection. Only users whose persisted
   * selection already matched saw the host's agent.
   */
  describe('overlay modelId', () => {
    beforeEach(() => {
      mockGetDeployments.mockResolvedValue({
        deployments: [opusDeployment, sigmaDeployment, whisperDeployment],
      });
    });

    it('keeps the overlay model for a first-time user after the pending id is cleared', async () => {
      contextMocks.selectedDeploymentId = null;

      renderOverlayHarness(sigmaDeployment.id);

      await waitFor(() => {
        expect(screen.getByLabelText('Selected deployment').textContent).toBe(
          sigmaDeployment.id,
        );
      });
      /* Clearing the pending id re-runs ConversationRoute's default restore. */
      await waitFor(() => {
        expect(screen.getByLabelText('Pending overlay model').textContent).toBe(
          'null',
        );
      });
      expect(screen.getByLabelText('Selected deployment').textContent).toBe(
        sigmaDeployment.id,
      );
    });

    it('prefers the overlay model over a different persisted selection', async () => {
      contextMocks.selectedDeploymentId = opusDeployment.id;

      renderOverlayHarness(sigmaDeployment.id);

      await waitFor(() => {
        expect(screen.getByLabelText('Selected deployment').textContent).toBe(
          sigmaDeployment.id,
        );
      });
      await waitFor(() => {
        expect(screen.getByLabelText('Pending overlay model').textContent).toBe(
          'null',
        );
      });
      expect(screen.getByLabelText('Selected deployment').textContent).toBe(
        sigmaDeployment.id,
      );
    });

    it('returns to the overlay model for the next new chat after viewing another conversation', async () => {
      contextMocks.selectedDeploymentId = opusDeployment.id;

      renderOverlayHarness(sigmaDeployment.id);

      await waitFor(() => {
        expect(screen.getByLabelText('Selected deployment').textContent).toBe(
          sigmaDeployment.id,
        );
      });

      await userEvent.click(screen.getByText('Open other conversation'));
      expect(screen.getByText('Viewing conversation')).toBeTruthy();

      await userEvent.click(screen.getByText('New chat'));

      await waitFor(() => {
        expect(screen.getByLabelText('Selected deployment').textContent).toBe(
          sigmaDeployment.id,
        );
      });
    });
  });
});
