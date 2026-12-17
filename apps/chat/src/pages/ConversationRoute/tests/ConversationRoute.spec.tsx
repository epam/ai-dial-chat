import { AttachmentCanvasProvider } from '@epam/ai-dial-attachment-canvas';
import {
  DeploymentItemDto,
  DialToolsetDto,
} from '@epam/ai-dial-chat-api-client';
import * as chatHooksModuleConversation from '@epam/ai-dial-chat-hooks/conversation';
import type { DeploymentConfigurationSchema } from '@epam/ai-dial-chat-shared';
import { SendOnEnter } from '@epam/ai-dial-conversation-input';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactNode, useEffect, useState, type Context } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as UserContextModule from '../../../context/auth/UserContext';
import * as DeploymentsContextModule from '../../../context/DeploymentsContext';
import * as IsolatedModelViewContextModule from '../../../context/IsolatedModelViewContext';
import * as NotificationContextModule from '../../../context/NotificationContext';
import * as OverlayContextMock from '../../../context/overlay/OverlayContext';
import { useAppConfig as mockUseAppConfig } from '../../../context/tests/app-config-context-mock';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import * as KeyboardShortcutModule from '../../../hooks/keyboard-shortcut/useKeyboardShortcutPreference';
import * as apiClient from '../../../server-api/api-client';
import * as conversationsApi from '../../../server-api/conversations.api';
import { AuthStatus } from '../../../types/auth-status';
import ConversationRoute from '../ConversationRoute';

const OverlayTestCtx = (
  OverlayContextMock as unknown as {
    _OverlayTestCtx: Context<
      { notifyConversationLoaded: () => void } | undefined
    >;
  }
)._OverlayTestCtx;

const overlayMocks = vi.hoisted(() => ({
  current: undefined as
    { notifyConversationLoaded: ReturnType<typeof vi.fn> } | undefined,
  notifyConversationLoaded: vi.fn(),
}));
const deploymentSelectorMocks = vi.hoisted(() => ({
  onSelectOrchestratorModel: undefined as
    | ((itemId: string, modelId: string) => void)
    | undefined,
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
    useDeploymentSelectorOverlay: ({
      onSelectOrchestratorModel,
    }: {
      onSelectOrchestratorModel?: (itemId: string, modelId: string) => void;
    }) => {
      deploymentSelectorMocks.onSelectOrchestratorModel =
        onSelectOrchestratorModel;
      return {
        renderOverlay: vi.fn(),
        catalogModal: null,
      };
    },
  }),
);
const mockOpenParametersPopup = vi.fn();
const mockRecognizeMentionsInInsertion = vi.fn();
/* Captured so a test can play the role of the prompt picker and hand text back
   through the route's own `onInsertText`. */
let capturedOnInsertText: ((text: string) => void) | undefined;
vi.mock('../../../components/PromptSelector/usePromptSelectorOverlay', () => ({
  usePromptSelectorOverlay: ({
    onInsertText,
  }: {
    onInsertText: (text: string) => void;
  }) => {
    capturedOnInsertText = onInsertText;
    return {
      renderOverlay: vi.fn(),
      promptCatalogModal: null,
      parametersPopup: null,
      openParametersPopup: mockOpenParametersPopup,
    };
  },
}));
/* The real hook needs SkillsProvider/FavoriteApplicationsContext, which this
 * harness does not mount; the stub mirrors its flag-off shape. */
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
    recognizeMentionsInInsertion: mockRecognizeMentionsInInsertion,
    selectSkillByUrl: vi.fn(),
    renderHistorySkillSegments: () => null,
    renderHistorySkills: () => null,
  }),
}));
vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
vi.mock('../../../context/DeploymentsContext');
vi.mock('../../../context/IsolatedModelViewContext', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../../context/IsolatedModelViewContext')
    >();
  return { ...actual, useIsolatedModelView: vi.fn() };
});
vi.mock(
  '../../../context/SkillsContext',
  async () => import('../../../context/tests/skills-context-mock'),
);
vi.mock('../../../context/ConversationsContext', () => ({
  useConversations: () => ({ refreshConversations: vi.fn() }),
}));
vi.mock('../../../context/auth/UserContext');
vi.mock('../../../context/NotificationContext');
vi.mock('../../../context/overlay/OverlayContext', async () => {
  const { createContext, useContext } = await import('react');
  const _OverlayTestCtx = createContext<
    { notifyConversationLoaded: () => void } | undefined
  >(undefined);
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
          key={String(starter.const)}
          type="button"
          onClick={() => onSelect(starter)}
        >
          {starter.title}
        </button>
      ))}
    </div>
  ),
}));
vi.mock('@epam/ai-dial-conversation-input', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-conversation-input')>();
  return {
    ...actual,
    ConversationInput: ({
      onSend,
      onUploadAttachment,
      deployments,
      selectedDeploymentId,
      isInputDisabled,
      message,
      textInsertion,
      sendOnEnter,
    }: {
      onSend?: (msg: string, att: never[]) => Promise<void> | void;
      onUploadAttachment?: (attachment: {
        name: string;
        file: File;
      }) => Promise<string>;
      deployments?: unknown[];
      selectedDeploymentId?: string | null;
      isInputDisabled?: boolean;
      message?: string;
      textInsertion?: { text: string; revision: number };
      sendOnEnter?: string;
    }) => (
      <div>
        <output aria-label="Catalog items count">
          {deployments?.length ?? 'none'}
        </output>
        <output aria-label="Selected deployment">
          {selectedDeploymentId ?? 'null'}
        </output>
        <output aria-label="Input disabled">
          {String(isInputDisabled ?? false)}
        </output>
        <output aria-label="Input message">{message ?? ''}</output>
        <output aria-label="Input insertion">
          {textInsertion?.revision ? textInsertion.text : ''}
        </output>
        <output aria-label="Input insertion revision">
          {textInsertion?.revision ?? 'none'}
        </output>
        <output aria-label="Send on enter">{sendOnEnter ?? 'none'}</output>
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
        <button
          type="button"
          onClick={() => {
            Promise.resolve(
              onUploadAttachment?.({
                name: 'file.pdf',
                file: new File(['content'], 'file.pdf', {
                  type: 'application/pdf',
                }),
              }),
            ).catch((_err: unknown) => {
              // intentional: test mock swallows rejection to avoid unhandled promise
            });
          }}
        >
          Upload
        </button>
      </div>
    ),
  };
});

const mockItems = [
  { id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' as const },
];

const renderRoute = () =>
  render(
    <MemoryRouter>
      <ConversationRoute />
    </MemoryRouter>,
    { wrapper: AttachmentCanvasProvider },
  );

const RouteStateDriver = ({ deploymentId }: { deploymentId: string }) => {
  const navigate = useNavigate();
  useEffect(() => {
    navigate('.', { replace: true, state: { deploymentId } });
  }, [deploymentId, navigate]);
  return null;
};

/* `<output>` carries an implicit role="status", so the probe needs no test id. */
const LocationStateProbe = () => {
  const { state } = useLocation();
  return (
    <output aria-label="Location state">{JSON.stringify(state ?? null)}</output>
  );
};

const renderRouteWithDeploymentState = (deploymentId: string) =>
  render(
    <MemoryRouter>
      <RouteStateDriver deploymentId={deploymentId} />
      <ConversationRoute />
    </MemoryRouter>,
    { wrapper: AttachmentCanvasProvider },
  );

describe('ConversationRoute', () => {
  const mockUseDeployments = vi.mocked(DeploymentsContextModule.useDeployments);
  const mockUseUser = vi.mocked(UserContextModule.useUser);
  const mockUseKeyboardShortcutPreference = vi.mocked(
    KeyboardShortcutModule.useKeyboardShortcutPreference,
  );
  const mockUseToolsMenu = vi.mocked(chatHooksModuleConversation.useToolsMenu);
  const mockUseNotification = vi.mocked(
    NotificationContextModule.useNotification,
  );
  const mockCreateConversation = vi.mocked(conversationsApi.createConversation);
  const mockRenameConversation = vi.mocked(conversationsApi.renameConversation);
  const mockUploadFile = vi.mocked(apiClient.filesApi.uploadFile);
  const mockAttachmentsToDtos = vi.mocked(
    chatHooksModuleConversation.attachmentsToDtos,
  );
  const mockUseIsolatedModelView = vi.mocked(
    IsolatedModelViewContextModule.useIsolatedModelView,
  );
  const mockShowNotification = vi.fn();
  const mockRestoreSelectedItemId = vi.fn();
  const mockRestoreDefaultSelection = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    /* Re-armed here because one test's `vi.restoreAllMocks()` wipes the
       implementation set on the shared spy. */
    mockUseAppConfig.mockReturnValue({
      status: 'ready',
      features: {},
      config: { asrModelId: null, transcribeSizeLimitBytes: 5 * 1024 * 1024 },
    });
    mockUseIsolatedModelView.mockReturnValue({
      isActive: false,
      isNotFound: false,
      resolvedDeploymentId: null,
    });
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'gpt-4o',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: mockRestoreSelectedItemId,
      restoreDefaultSelection: mockRestoreDefaultSelection,
      selectedDeploymentConfiguration: null,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });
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
    mockCreateConversation.mockResolvedValue({
      id: 'bucket/path__Hello',
    } as never);
    mockUploadFile.mockResolvedValue({ url: 'https://example.com/file.pdf' });
    mockAttachmentsToDtos.mockReturnValue(undefined);
    mockUseKeyboardShortcutPreference.mockReturnValue({
      preference: SendOnEnter.Enter,
      setPreference: vi.fn(),
    });
    mockUseToolsMenu.mockReturnValue({
      toolsMenuItems: [],
      onToolToggle: vi.fn(),
      toolConfigurationValue: {},
      restoreToolConfiguration: vi.fn(),
    });
    mockUseNotification.mockReturnValue(
      createNotificationContextValue(mockShowNotification),
    );
  });

  it('passes catalog items and selectedItemId into ConversationInput', async () => {
    renderRoute();
    await waitFor(() => {
      expect(screen.getByLabelText('Catalog items count').textContent).toBe(
        '1',
      );
      expect(screen.getByLabelText('Selected deployment').textContent).toBe(
        'gpt-4o',
      );
    });
  });

  it('restores deploymentId when router state changes while composer stays mounted', async () => {
    const view = renderRouteWithDeploymentState('gpt-4o-mini');

    await waitFor(() => {
      expect(mockRestoreSelectedItemId).toHaveBeenCalledWith('gpt-4o-mini');
    });

    view.rerender(
      <MemoryRouter>
        <RouteStateDriver deploymentId="gpt-4.1" />
        <ConversationRoute />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockRestoreSelectedItemId).toHaveBeenCalledWith('gpt-4.1');
    });
  });

  it('calls restoreDefaultSelection on mount when there is no router-state deploymentId and no pending overlay model', async () => {
    renderRoute();

    await waitFor(() => {
      expect(mockRestoreDefaultSelection).toHaveBeenCalledOnce();
    });
    expect(mockRestoreSelectedItemId).not.toHaveBeenCalled();
  });

  it('does not call restoreDefaultSelection when mounted with an explicit router-state deploymentId', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: '/', state: { deploymentId: 'gpt-4o-mini' } },
        ]}
      >
        <ConversationRoute />
      </MemoryRouter>,
      { wrapper: AttachmentCanvasProvider },
    );

    await waitFor(() => {
      expect(mockRestoreSelectedItemId).toHaveBeenCalledWith('gpt-4o-mini');
    });
    expect(mockRestoreDefaultSelection).not.toHaveBeenCalled();
  });

  /*
   * `history.state` survives a reload, so a route-state deployment that is not
   * consumed would keep overriding the configured default on every refresh.
   */
  it('clears the router-state deploymentId once consumed, so a reload resolves the default instead', async () => {
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: '/', state: { deploymentId: 'gpt-4o-mini' } },
        ]}
      >
        <LocationStateProbe />
        <ConversationRoute />
      </MemoryRouter>,
      { wrapper: AttachmentCanvasProvider },
    );

    await waitFor(() => {
      expect(mockRestoreSelectedItemId).toHaveBeenCalledWith('gpt-4o-mini');
    });

    await waitFor(() => {
      expect(
        screen.getByRole('status', { name: 'Location state' }).textContent,
      ).toBe('null');
    });
    /* The clearing navigation must not undo the selection it just applied. */
    expect(mockRestoreDefaultSelection).not.toHaveBeenCalled();
  });

  it('does not call restoreDefaultSelection while an overlay pending model selection is awaiting resolution', async () => {
    render(
      <MemoryRouter>
        <OverlayTestCtx.Provider
          value={
            {
              notifyConversationLoaded: overlayMocks.notifyConversationLoaded,
              pendingModelId: 'overlay-model',
            } as never
          }
        >
          <ConversationRoute />
        </OverlayTestCtx.Provider>
      </MemoryRouter>,
      { wrapper: AttachmentCanvasProvider },
    );

    await waitFor(() => {
      expect(overlayMocks.notifyConversationLoaded).toHaveBeenCalledOnce();
    });
    expect(mockRestoreDefaultSelection).not.toHaveBeenCalled();
  });

  it('notifies overlay when overlay context becomes available after initial render', async () => {
    let setOverlay!: (
      v: { notifyConversationLoaded: () => void } | undefined,
    ) => void;
    const OverlayDriver = ({ children }: { children: ReactNode }) => {
      const [overlay, setO] = useState<
        { notifyConversationLoaded: () => void } | undefined
      >(undefined);
      // eslint-disable-next-line react-hooks/globals
      setOverlay = setO;
      return (
        <OverlayTestCtx.Provider value={overlay}>
          {children}
        </OverlayTestCtx.Provider>
      );
    };

    render(
      <MemoryRouter>
        <OverlayDriver>
          <ConversationRoute />
        </OverlayDriver>
      </MemoryRouter>,
      { wrapper: AttachmentCanvasProvider },
    );

    expect(overlayMocks.notifyConversationLoaded).not.toHaveBeenCalled();

    await act(async () => {
      setOverlay({
        notifyConversationLoaded: overlayMocks.notifyConversationLoaded,
      });
    });

    expect(overlayMocks.notifyConversationLoaded).toHaveBeenCalledOnce();
  });

  it('notifies overlay only once deployments have loaded, so createConversation has a default deployment', () => {
    const loadedDeployments = mockUseDeployments();
    mockUseDeployments.mockReturnValue({
      ...loadedDeployments,
      selectedItemId: null,
      isLoading: true,
    });
    const renderWithOverlay = () => (
      <MemoryRouter>
        <OverlayTestCtx.Provider
          value={{
            notifyConversationLoaded: overlayMocks.notifyConversationLoaded,
          }}
        >
          <ConversationRoute />
        </OverlayTestCtx.Provider>
      </MemoryRouter>
    );

    const { rerender } = render(renderWithOverlay(), {
      wrapper: AttachmentCanvasProvider,
    });

    expect(overlayMocks.notifyConversationLoaded).not.toHaveBeenCalled();

    mockUseDeployments.mockReturnValue(loadedDeployments);
    rerender(renderWithOverlay());

    expect(overlayMocks.notifyConversationLoaded).toHaveBeenCalledOnce();

    // A later reload of the catalog must not announce readiness a second time.
    mockUseDeployments.mockReturnValue({
      ...loadedDeployments,
      isLoading: true,
    });
    rerender(renderWithOverlay());
    mockUseDeployments.mockReturnValue(loadedDeployments);
    rerender(renderWithOverlay());

    expect(overlayMocks.notifyConversationLoaded).toHaveBeenCalledOnce();
  });

  it('uses selectedItemId and omits orchestrator_model when no options are available', async () => {
    renderRoute();
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    await act(async () => {
      sendButton.click();
    });

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Hello',
        'gpt-4o',
        undefined,
        undefined,
        undefined,
        undefined,
      );
    });
  });

  it('sends the selected orchestrator model in the new conversation configuration', async () => {
    const selectedDeploymentConfiguration: DeploymentConfigurationSchema = {
      type: 'object',
      properties: {
        orchestrator_model: {
          oneOf: [
            { const: 'model-a', title: 'Model A' },
            { const: 'model-b', title: 'Model B' },
          ],
          default: 'model-a',
        },
      },
    };
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'gpt-4o',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: mockRestoreSelectedItemId,
      restoreDefaultSelection: mockRestoreDefaultSelection,
      selectedDeploymentConfiguration,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });

    renderRoute();
    act(() => {
      deploymentSelectorMocks.onSelectOrchestratorModel?.(
        'gpt-4o',
        'model-b',
      );
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Hello',
        'gpt-4o',
        undefined,
        { orchestrator_model: 'model-b' },
        undefined,
        undefined,
      );
    });
  });

  it('shows API validation message in a toast when conversation creation fails', async () => {
    mockCreateConversation.mockRejectedValueOnce({
      response: {
        json: vi.fn().mockResolvedValue({
          message: [
            'deploymentId must contain only supported characters or valid percent-encoded bytes',
          ],
          error: 'Bad Request',
          statusCode: 400,
        }),
      },
    });

    renderRoute();
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    await act(async () => {
      sendButton.click();
    });

    await waitFor(() => {
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        message:
          'deploymentId must contain only supported characters or valid percent-encoded bytes',
      });
    });
  });

  it('uploads attachments through onUploadAttachment before send', async () => {
    renderRoute();
    const uploadButton = await screen.findByRole('button', { name: 'Upload' });

    await act(async () => {
      uploadButton.click();
    });

    await waitFor(() => {
      expect(mockUploadFile).toHaveBeenCalledWith(
        expect.objectContaining({
          bucket: 'user-bucket',
          file: expect.any(File),
        }),
      );
    });
  });

  it('does not call apiCreateConversation when selectedItemId is null', async () => {
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: null,
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: null,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });

    renderRoute();
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    await act(async () => {
      sendButton.click();
    });

    expect(mockCreateConversation).not.toHaveBeenCalled();
  });

  it('passes isInputDisabled=true when dial:chatMessageInputDisabled is true', async () => {
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'gpt-4o',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: {
        isChatMessageInputDisabled: true,
      },
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });
    renderRoute();
    await waitFor(() => {
      expect(screen.getByLabelText('Input disabled').textContent).toBe('true');
    });
  });

  it('passes isInputDisabled=false when selectedDeploymentConfiguration is null', async () => {
    renderRoute();
    await waitFor(() => {
      expect(screen.getByLabelText('Input disabled').textContent).toBe('false');
    });
  });

  it('passes isInputDisabled=false when dial:chatMessageInputDisabled is absent', async () => {
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'gpt-4o',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: { type: 'object' },
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });
    renderRoute();
    await waitFor(() => {
      expect(screen.getByLabelText('Input disabled').textContent).toBe('false');
    });
  });

  it('renders Quick Apps intro text and populates input from non-submit starter', async () => {
    mockUseDeployments.mockReturnValue({
      items: [
        {
          ...mockItems[0],
          conversationStarters: {
            introText: 'Choose how to start',
            autoSubmit: false,
            chatMessageInputDisabled: true,
            starters: [{ title: 'Draft', text: 'Write a draft' }],
          },
        },
      ],
      selectedItemId: 'gpt-4o',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: null,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: function (
        _item: DeploymentItemDto | DialToolsetDto,
      ): void {
        throw new Error('Function not implemented.');
      },
    });

    renderRoute();

    expect(await screen.findByText('Choose how to start')).toBeTruthy();
    expect(screen.getByLabelText('Input disabled').textContent).toBe('true');

    await userEvent.click(screen.getByText('Draft'));

    expect(screen.getByLabelText('Input message').textContent).toBe(
      'Write a draft',
    );
    expect(mockCreateConversation).not.toHaveBeenCalled();
  });

  it('uses Quick Apps populate-only behavior even when the deployment configuration mirrors a submit-only schema starter', async () => {
    const selectedDeploymentConfiguration: DeploymentConfigurationSchema = {
      type: 'object',
      isChatMessageInputDisabled: true,
      properties: {
        starter: {
          description: 'Choose how to start',
          oneOf: [
            {
              const: 0,
              title: 'Draft',
              'dial:widgetOptions': {
                populateText: null,
                submit: true,
                confirmationMessage: null,
              },
            },
          ],
        },
      },
    };
    mockUseDeployments.mockReturnValue({
      items: [
        {
          ...mockItems[0],
          conversationStarters: {
            introText: 'Choose how to start',
            autoSubmit: false,
            chatMessageInputDisabled: false,
            starters: [{ title: 'Draft', text: 'Write a draft' }],
          },
        },
      ],
      selectedItemId: 'gpt-4o',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });

    renderRoute();

    expect(screen.getByLabelText('Input disabled').textContent).toBe('false');

    await userEvent.click(screen.getByText('Draft'));

    expect(screen.getByLabelText('Input message').textContent).toBe(
      'Write a draft',
    );
    expect(screen.getByLabelText('Input disabled').textContent).toBe('false');
    expect(mockCreateConversation).not.toHaveBeenCalled();
  });

  it('creates a conversation from auto-submit Quick Apps starter without configuration value', async () => {
    mockUseDeployments.mockReturnValue({
      items: [
        {
          ...mockItems[0],
          conversationStarters: {
            autoSubmit: true,
            starters: [{ title: 'Summarize', text: 'Summarize this' }],
          },
        },
      ],
      selectedItemId: 'gpt-4o',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: null,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: function (
        _item: DeploymentItemDto | DialToolsetDto,
      ): void {
        throw new Error('Function not implemented.');
      },
    });

    renderRoute();

    await userEvent.click(screen.getByText('Summarize'));

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Summarize this',
        'gpt-4o',
        [],
        undefined,
      );
    });
  });

  it('passes submit starter values as deployment configuration', async () => {
    const selectedDeploymentConfiguration: DeploymentConfigurationSchema = {
      type: 'object',
      properties: {
        starter: {
          oneOf: [
            {
              const: 0,
              title: 'OCR image',
              'dial:widgetOptions': {
                populateText: 'Scan this image',
                submit: true,
                confirmationMessage: null,
              },
            },
          ],
        },
      },
    };
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'deepseek-ocr-2',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });

    renderRoute();

    await userEvent.click(screen.getByText('OCR image'));

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Scan this image',
        'deepseek-ocr-2',
        [],
        { starter: 0 },
      );
    });
  });

  it('lets tool configuration override submit starter configuration on key conflict', async () => {
    mockUseToolsMenu.mockReturnValue({
      toolsMenuItems: [],
      onToolToggle: vi.fn(),
      toolConfigurationValue: { starter: true },
      restoreToolConfiguration: vi.fn(),
    });
    const selectedDeploymentConfiguration: DeploymentConfigurationSchema = {
      type: 'object',
      properties: {
        starter: {
          oneOf: [
            {
              const: 0,
              title: 'Starter override',
              'dial:widgetOptions': {
                populateText: 'Run starter',
                submit: true,
                confirmationMessage: null,
              },
            },
          ],
        },
      },
    };
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'deepseek-ocr-2',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });

    renderRoute();

    await userEvent.click(screen.getByText('Starter override'));

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Run starter',
        'deepseek-ocr-2',
        [],
        { starter: true },
      );
    });
  });

  it('uses each starter own prompt instead of the shared schema description', async () => {
    const selectedDeploymentConfiguration: DeploymentConfigurationSchema = {
      type: 'object',
      properties: {
        starter: {
          description: 'Choose how to start',
          oneOf: [
            {
              const: 0,
              title: 'OCR image',
              'dial:widgetOptions': {
                populateText: 'Scan this image',
                submit: true,
                confirmationMessage: null,
              },
            },
            {
              const: 1,
              title: 'Summarize',
              'dial:widgetOptions': {
                populateText: 'Summarize this document',
                submit: true,
                confirmationMessage: null,
              },
            },
          ],
        },
      },
    };
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'deepseek-ocr-2',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });

    renderRoute();

    await userEvent.click(screen.getByText('Summarize'));

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Summarize this document',
        'deepseek-ocr-2',
        [],
        { starter: 1 },
      );
    });
  });

  it('keeps display text when submitted starter populateText is null', async () => {
    const selectedDeploymentConfiguration: DeploymentConfigurationSchema = {
      type: 'object',
      properties: {
        button: {
          description: 'Pick a number',
          oneOf: [
            {
              const: 2,
              title: '2',
              'dial:widgetOptions': {
                populateText: null,
                submit: true,
                confirmationMessage: null,
              },
            },
          ],
        },
      },
    };
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'form-example',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });

    renderRoute();

    await userEvent.click(screen.getByText('2'));

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Pick a number',
        'form-example',
        [],
        { button: 2 },
      );
    });
  });

  it('shows API validation message in a toast when submitted starter creation fails', async () => {
    const selectedDeploymentConfiguration: DeploymentConfigurationSchema = {
      type: 'object',
      properties: {
        starter: {
          oneOf: [
            {
              const: 0,
              title: 'OCR image',
              'dial:widgetOptions': {
                populateText: 'Scan this image',
                submit: true,
                confirmationMessage: null,
              },
            },
          ],
        },
      },
    };
    mockUseDeployments.mockReturnValue({
      items: mockItems,
      selectedItemId: 'deepseek-ocr-2',
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });
    mockCreateConversation.mockRejectedValueOnce({
      response: {
        json: vi.fn().mockResolvedValue({
          message: 'Deployment is not available',
          error: 'Bad Request',
          statusCode: 400,
        }),
      },
    });

    renderRoute();

    await userEvent.click(screen.getByText('OCR image'));

    await waitFor(() => {
      expect(mockShowNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        message: 'Deployment is not available',
      });
    });
  });

  it('passes sendOnEnter=enter to ConversationInput when preference is Enter', async () => {
    mockUseKeyboardShortcutPreference.mockReturnValue({
      preference: SendOnEnter.Enter,
      setPreference: vi.fn(),
    });
    renderRoute();
    await waitFor(() => {
      expect(screen.getByLabelText('Send on enter').textContent).toBe(
        SendOnEnter.Enter,
      );
    });
  });

  it('passes sendOnEnter=meta-enter to ConversationInput when preference is MetaEnter', async () => {
    mockUseKeyboardShortcutPreference.mockReturnValue({
      preference: SendOnEnter.MetaEnter,
      setPreference: vi.fn(),
    });
    renderRoute();
    await waitFor(() => {
      expect(screen.getByLabelText('Send on enter').textContent).toBe(
        SendOnEnter.MetaEnter,
      );
    });
  });

  it('shows exactly one network-error notification when three uploads fail offline simultaneously', async () => {
    renderRoute();
    const uploadButton = await screen.findByRole('button', { name: 'Upload' });

    vi.useFakeTimers();
    mockUploadFile.mockRejectedValue(new Error('Failed to fetch'));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    await act(async () => {
      uploadButton.click();
      uploadButton.click();
      uploadButton.click();
    });

    expect(mockShowNotification).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(700);
    });

    expect(mockShowNotification).toHaveBeenCalledOnce();
    expect(mockShowNotification).toHaveBeenCalledWith(
      expect.objectContaining({ variant: NotificationVariant.Error }),
    );

    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('creates a text-only conversation when bucket is empty', async () => {
    mockUseUser.mockReturnValue({
      user: {
        sub: 'u1',
        providerId: 'p1',
        claims: {},
        bucket: '',
        isAdmin: false,
      },
      status: AuthStatus.Authenticated,
      refresh: vi.fn(),
      reset: vi.fn(),
    });

    renderRoute();
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    await act(async () => {
      sendButton.click();
    });

    await waitFor(() => {
      expect(mockCreateConversation).toHaveBeenCalledWith(
        'Hello',
        'gpt-4o',
        undefined,
        undefined,
        undefined,
        undefined,
      );
    });
  });

  /* [#8754](https://github.com/epam/ai-dial-chat/issues/8754): a picked prompt arrived on the composer's `message` channel,
   * which replaces the whole textarea value, so a draft typed before opening the
   * picker was destroyed with no way to get it back. The caret-insert mechanics
   * themselves live in the Input component's own suite. */
  describe('inserting a picked prompt', () => {
    const renderAndWaitForPicker = async () => {
      renderRoute();
      await waitFor(() => expect(capturedOnInsertText).toBeDefined());
    };

    it('hands the prompt to the composer on the insert channel', async () => {
      await renderAndWaitForPicker();

      act(() => capturedOnInsertText?.('Prompt body'));

      expect(screen.getByLabelText('Input insertion').textContent).toBe(
        'Prompt body',
      );
    });

    it('does not write the prompt to the channel that replaces the draft', async () => {
      await renderAndWaitForPicker();

      act(() => capturedOnInsertText?.('Prompt body'));

      expect(screen.getByLabelText('Input message').textContent).toBe('');
    });

    it('hands the prompt to skill-mention recognition before inserting it (#9354)', async () => {
      await renderAndWaitForPicker();

      act(() => capturedOnInsertText?.('Run /report'));

      expect(mockRecognizeMentionsInInsertion).toHaveBeenCalledWith(
        'Run /report',
      );
    });

    it('re-inserts the same prompt when it is picked twice', async () => {
      await renderAndWaitForPicker();

      act(() => capturedOnInsertText?.('Prompt body'));
      expect(
        screen.getByLabelText('Input insertion revision').textContent,
      ).toBe('1');

      act(() => capturedOnInsertText?.('Prompt body'));

      expect(
        screen.getByLabelText('Input insertion revision').textContent,
      ).toBe('2');
    });
  });

  describe('prompt content from router state', () => {
    it('seeds the composer with the prompt body passed as router state', async () => {
      render(
        <MemoryRouter
          initialEntries={[
            { pathname: '/', state: { promptContent: 'Summarize:' } },
          ]}
        >
          <ConversationRoute />
        </MemoryRouter>,
        { wrapper: AttachmentCanvasProvider },
      );

      await waitFor(() => {
        expect(screen.getByLabelText('Input message').textContent).toBe(
          'Summarize:',
        );
      });
    });

    it('leaves the composer empty when no prompt content is passed', async () => {
      renderRoute();

      await waitFor(() => {
        expect(mockRestoreDefaultSelection).toHaveBeenCalled();
      });
      expect(screen.getByLabelText('Input message').textContent).toBe('');
    });

    it('does not select a deployment when seeding from prompt content', async () => {
      render(
        <MemoryRouter
          initialEntries={[
            { pathname: '/', state: { promptContent: 'Summarize:' } },
          ]}
        >
          <ConversationRoute />
        </MemoryRouter>,
        { wrapper: AttachmentCanvasProvider },
      );

      await waitFor(() => {
        expect(screen.getByLabelText('Input message').textContent).toBe(
          'Summarize:',
        );
      });
      expect(mockRestoreSelectedItemId).not.toHaveBeenCalled();
    });
  });

  /* TODO: remove in next release */
  describe('isolated model view', () => {
    it('preselects the resolved deployment without persisting it as the default', async () => {
      mockUseIsolatedModelView.mockReturnValue({
        isActive: true,
        isNotFound: false,
        resolvedDeploymentId: 'gpt-4o',
      });

      renderRoute();

      await waitFor(() => {
        expect(mockRestoreSelectedItemId).toHaveBeenCalledWith('gpt-4o');
      });
      expect(mockRestoreDefaultSelection).not.toHaveBeenCalled();
    });

    it('does not call restoreDefaultSelection while the deployment is still resolving', async () => {
      mockUseIsolatedModelView.mockReturnValue({
        isActive: true,
        isNotFound: false,
        resolvedDeploymentId: null,
      });

      renderRoute();

      await waitFor(() => {
        expect(screen.getByLabelText('Catalog items count').textContent).toBe(
          '1',
        );
      });
      expect(mockRestoreDefaultSelection).not.toHaveBeenCalled();
      expect(mockRestoreSelectedItemId).not.toHaveBeenCalled();
    });

    it('renders NoDataContent instead of the composer when the model is not found', async () => {
      mockUseIsolatedModelView.mockReturnValue({
        isActive: true,
        isNotFound: true,
        resolvedDeploymentId: null,
      });

      renderRoute();

      await waitFor(() => {
        expect(
          screen.getByText('chat.isolatedModelNotFoundTitle'),
        ).toBeTruthy();
      });
      expect(screen.queryByLabelText('Catalog items count')).toBeNull();
    });

    it('renames the conversation to isolated_<modelId> after the first message creates it', async () => {
      mockUseIsolatedModelView.mockReturnValue({
        isActive: true,
        isNotFound: false,
        resolvedDeploymentId: 'gpt 4!',
      });

      renderRoute();
      const sendButton = await screen.findByRole('button', { name: 'Send' });

      await act(async () => {
        sendButton.click();
      });

      await waitFor(() => {
        expect(mockRenameConversation).toHaveBeenCalledWith(
          'path__Hello',
          'isolated_gpt4',
        );
      });
    });

    it('renames the conversation after a submit starter creates it', async () => {
      mockUseIsolatedModelView.mockReturnValue({
        isActive: true,
        isNotFound: false,
        resolvedDeploymentId: 'gpt-4o',
      });
      mockUseDeployments.mockReturnValue({
        items: [
          {
            ...mockItems[0],
            conversationStarters: {
              autoSubmit: true,
              starters: [{ title: 'Summarize', text: 'Summarize this' }],
            },
          },
        ],
        selectedItemId: 'gpt-4o',
        setSelectedItemId: vi.fn(),
        restoreSelectedItemId: mockRestoreSelectedItemId,
        restoreDefaultSelection: mockRestoreDefaultSelection,
        selectedDeploymentConfiguration: null,
        isLoading: false,
        error: null,
        schemas: [],
        toolsets: [],
        refetchToolsets: vi.fn(),
        refetchDeployments: vi.fn(),
        selectedDeploymentDetails: null,
        isDeploymentDetailsLoading: false,
        mergeSharedItem: vi.fn(),
      });

      renderRoute();

      await userEvent.click(screen.getByText('Summarize'));

      await waitFor(() => {
        expect(mockRenameConversation).toHaveBeenCalledWith(
          'path__Hello',
          'isolated_gpt-4o',
        );
      });
    });

    it('does not rename the conversation when isolated view is not active', async () => {
      renderRoute();
      const sendButton = await screen.findByRole('button', { name: 'Send' });

      await act(async () => {
        sendButton.click();
      });

      await waitFor(() => {
        expect(mockCreateConversation).toHaveBeenCalledOnce();
      });
      expect(mockRenameConversation).not.toHaveBeenCalled();
    });
  });

  describe('pending parameterized prompt from router state', () => {
    it('opens the parameters popup for a pendingPrompt passed as router state', async () => {
      const pendingPrompt = {
        id: 'prompts/my-bucket/Work/AI/summarize',
        name: 'summarize',
        content: 'Summarize {{text}}',
        description: 'A summarizer prompt',
      };

      render(
        <MemoryRouter
          initialEntries={[{ pathname: '/', state: { pendingPrompt } }]}
        >
          <ConversationRoute />
        </MemoryRouter>,
        { wrapper: AttachmentCanvasProvider },
      );

      await waitFor(() => {
        expect(mockOpenParametersPopup).toHaveBeenCalledWith(pendingPrompt);
      });
      expect(screen.getByLabelText('Input message').textContent).toBe('');
    });
  });
});
