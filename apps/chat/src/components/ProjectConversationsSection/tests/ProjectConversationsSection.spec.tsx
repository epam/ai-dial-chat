import {
  ResponseError,
  type DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import { useProjectConversations } from '@epam/ai-dial-chat-hooks/project';
import type { DeploymentItem } from '@epam/ai-dial-chat-shared';
import { ProjectOutputs } from '@epam/ai-dial-projects';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ButtonsI18nKeys,
  ChatI18nKeys,
  ConversationPanelI18nKeys,
  ProjectsI18nKeys,
} from '../../../constants/translation-keys';
import { useDeployments } from '../../../context/DeploymentsContext';
import { useNotification } from '../../../context/NotificationContext';
import { createDeploymentsContextValue } from '../../../context/tests/deployments-context-mock';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { projectsClient } from '../../../hooks/projects/projects-client';
import {
  createProjectConversation,
  deleteProjectConversation,
  listProjectConversations,
  markProjectConversationViewed,
  renameProjectConversation,
  saveProjectConversation,
} from '../../../server-api/project-conversations.api';
import ProjectConversationsSection from '../ProjectConversationsSection';

/* Components here render without AppConfigProvider; resolve icons without a themes base URL. */
vi.mock('../../../hooks/catalog/useResolveCatalogIconUrl', async () => {
  const { resolveCatalogIconUrl } = await import('../../../utils/icon-path');
  return { useResolveCatalogIconUrl: () => resolveCatalogIconUrl };
});

const { composerMenus } = vi.hoisted(() => ({
  composerMenus: {
    composerProps: {},
    modals: null,
    selectedSkills: [{ id: 'skills/a1b2c3/tone' }],
    resetSkillMentions: vi.fn(),
    seedSkillMentions: vi.fn(),
  },
}));

const { composerProps, overlayOptions } = vi.hoisted(() => ({
  composerProps: vi.fn(),
  overlayOptions: vi.fn(),
}));

vi.mock('../../../hooks/conversation/useComposerMenus', () => ({
  useComposerMenus: () => composerMenus,
}));
vi.mock('../../../context/DeploymentsContext');
vi.mock('../../../context/NotificationContext');
vi.mock('../../DeploymentSelector/useDeploymentSelectorOverlay', () => ({
  useDeploymentSelectorOverlay: (options: unknown) => {
    overlayOptions(options);
    return {
      renderOverlay: () => null,
      catalogModal: null,
    };
  },
}));
vi.mock('@epam/ai-dial-chat-hooks/conversation', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-chat-hooks/conversation')
  >()),
  useToolsMenu: () => ({
    toolsMenuItems: [],
    onToolToggle: vi.fn(),
    toolConfigurationValue: undefined,
  }),
}));
/* The composer is the new-conversation screen's own component; a stand-in sends one message. */
vi.mock('../../NewConversationComposer/NewConversationComposer', () => ({
  default: ({
    placeholder,
    onCreateConversation,
    ...props
  }: {
    placeholder: string;
    onCreateConversation: (
      message: string,
      attachments: unknown[],
      settings: Record<string, unknown>,
    ) => Promise<void>;
    deployments: DeploymentItem[];
    selectedDeploymentId: string | null;
  }) => {
    composerProps(props);
    return (
      <button
        type="button"
        onClick={() => {
          onCreateConversation('Draft an article', [], {
            systemPrompt: 'Be brief',
            temperature: 0.5,
          }).catch(() => undefined);
        }}
      >
        {placeholder}
      </button>
    );
  },
}));
vi.mock('../../../server-api/project-conversations.api', () => ({
  listProjectConversations: vi.fn(),
  createProjectConversation: vi.fn(),
  saveProjectConversation: vi.fn(),
  renameProjectConversation: vi.fn(),
  deleteProjectConversation: vi.fn(),
  markProjectConversationViewed: vi.fn(),
}));

const PROJECT_ID = 'projects/a1b2c3/q4';
const CHAT_ID = `${PROJECT_ID}/.conversations/gpt-4o__Old__1`;
const showNotification = vi.fn();
const restoreDefaultSelection = vi.fn();
const onChatCreateStart = vi.fn();
const onChatCreateFailed = vi.fn();

/* The page owns the list state; the harness plays the page. */
const SectionHarness = ({
  canEdit,
  outputs,
}: {
  canEdit: boolean;
  outputs?: ReactNode;
}) => {
  const conversations = useProjectConversations(projectsClient, PROJECT_ID);
  return (
    <ProjectConversationsSection
      projectId={PROJECT_ID}
      projectName="Q4 launch"
      canEdit={canEdit}
      conversations={conversations}
      outputs={outputs}
      onChatCreateStart={onChatCreateStart}
      onChatCreateFailed={onChatCreateFailed}
    />
  );
};

const renderSection = (canEdit = true, outputs?: ReactNode) => {
  const router = createMemoryRouter(
    [
      {
        path: '/projects/view/:bucket/*',
        element: <SectionHarness canEdit={canEdit} outputs={outputs} />,
      },
      { path: '/projects/chat/:bucket/*', element: <p>project chat</p> },
    ],
    { initialEntries: ['/projects/view/a1b2c3/q4'] },
  );
  render(<RouterProvider router={router} />);
  return { router };
};

describe('ProjectConversationsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    vi.mocked(useDeployments).mockReturnValue(
      createDeploymentsContextValue({
        items: [
          {
            id: 'gpt-4o',
            displayName: 'GPT-4o',
            type: 'model',
          },
        ],
        selectedItemId: 'gpt-4o',
        restoreDefaultSelection,
      }),
    );
    vi.mocked(listProjectConversations).mockResolvedValue({
      items: [
        {
          id: CHAT_ID,
          name: 'gpt-4o__Old__1',
          title: 'Old title',
          isUnread: false,
        },
      ],
    });
  });

  it('keeps models available and only offers Quick Apps as agents in the input and picker overlay', () => {
    const model: DeploymentItemDto = {
      id: 'model',
      displayName: 'Model',
      type: 'model',
    };
    const quickApp: DeploymentItemDto = {
      id: 'quick-app',
      displayName: 'Quick App',
      type: 'application',
      applicationTypeSchemaId: 'schema-1',
    };
    const customApp: DeploymentItemDto = {
      id: 'custom-app',
      type: 'application',
      displayName: 'Custom App',
    };
    const codeApp: DeploymentItemDto = {
      id: 'code-app',
      type: 'application',
      displayName: 'Code App',
      applicationTypeSchemaId: 'custom_app',
    };
    vi.mocked(useDeployments).mockReturnValue(
      createDeploymentsContextValue({
        items: [model, quickApp, customApp, codeApp],
        schemas: [{ id: 'schema-1', displayName: 'Quick app 2.0' }],
        selectedItemId: 'quick-app',
        restoreDefaultSelection,
      }),
    );

    renderSection();

    expect(composerProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        deployments: [
          expect.objectContaining({ id: 'model' }),
          expect.objectContaining({ id: 'quick-app' }),
        ],
        selectedDeploymentId: 'quick-app',
      }),
    );
    const deploymentFilter =
      overlayOptions.mock.lastCall?.[0]?.deploymentFilter;
    expect(deploymentFilter?.(model)).toBe(true);
    expect(overlayOptions.mock.lastCall?.[0]?.visibleTypes).toBeUndefined();
    expect(deploymentFilter?.(quickApp)).toBe(true);
    expect(deploymentFilter?.(customApp)).toBe(false);
    expect(deploymentFilter?.(codeApp)).toBe(false);
  });

  it('does not send with an incompatible global selection', async () => {
    vi.mocked(useDeployments).mockReturnValue(
      createDeploymentsContextValue({
        items: [
          { id: 'custom-app', type: 'application', displayName: 'Custom App' },
          {
            id: 'other-model',
            displayName: 'Other Model',
            type: 'model',
            reference: 'custom-app',
          },
        ],
        selectedItemId: 'custom-app',
        restoreDefaultSelection,
      }),
    );
    renderSection();

    await userEvent.click(
      screen.getByRole('button', { name: ChatI18nKeys.Placeholder }),
    );

    expect(composerProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        deployments: [expect.objectContaining({ id: 'other-model' })],
        selectedDeploymentId: null,
      }),
    );
    expect(createProjectConversation).not.toHaveBeenCalled();
  });

  it('renders the last-used time from the listed chat metadata', async () => {
    const now = new Date(2026, 11, 15, 12).getTime();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      vi.mocked(listProjectConversations).mockResolvedValue({
        items: [
          {
            id: CHAT_ID,
            name: 'gpt-4o__Old__1',
            title: 'Old title',
            isUnread: false,
            updatedAt: now - 2 * 60_000,
          },
        ],
      });
      const { router } = renderSection(false);

      await userEvent.click(await screen.findByText('2 minutes ago'));

      await waitFor(() =>
        expect(router.state.location.pathname).toBe(
          '/projects/chat/a1b2c3/q4/.conversations/gpt-4o__Old__1',
        ),
      );
    } finally {
      clock.mockRestore();
    }
  });

  it('marks an unread chat read and opens it', async () => {
    vi.mocked(listProjectConversations).mockResolvedValue({
      items: [
        {
          id: CHAT_ID,
          name: 'gpt-4o__Old__1',
          title: 'Old title',
          isUnread: true,
        },
      ],
    });
    vi.mocked(markProjectConversationViewed).mockResolvedValue(undefined);
    const { router } = renderSection();
    const row = await screen.findByRole('button', {
      name: ProjectsI18nKeys.ChatsOpenLabelNoAuthor,
      description: ConversationPanelI18nKeys.UnreadIndicatorLabel,
    });

    await userEvent.click(row);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/projects/chat/a1b2c3/q4/.conversations/gpt-4o__Old__1',
      ),
    );
    expect(markProjectConversationViewed).toHaveBeenCalledWith(CHAT_ID);
  });

  it('opens the new chat after the first message', async () => {
    const created = { id: `${PROJECT_ID}/.conversations/gpt-4o__Draft__2` };
    vi.mocked(createProjectConversation).mockResolvedValue(created as never);
    vi.mocked(saveProjectConversation).mockResolvedValue(created as never);
    const { router } = renderSection();

    await userEvent.click(
      screen.getByRole('button', {
        name: ChatI18nKeys.Placeholder,
      }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/projects/chat/a1b2c3/q4/.conversations/gpt-4o__Draft__2',
      ),
    );
    expect(createProjectConversation).toHaveBeenCalledWith(
      PROJECT_ID,
      'Draft an article',
      'gpt-4o',
      undefined,
      undefined,
      undefined,
      [{ id: 'skills/a1b2c3/tone' }],
    );
    expect(composerMenus.resetSkillMentions).toHaveBeenCalledOnce();
    expect(saveProjectConversation).toHaveBeenCalledWith(
      created.id,
      expect.objectContaining({ prompt: 'Be brief', temperature: 0.5 }),
    );
    expect(restoreDefaultSelection).toHaveBeenCalled();
    expect(onChatCreateStart).toHaveBeenCalledOnce();
    expect(onChatCreateFailed).not.toHaveBeenCalled();
  });

  it('tells the page a chat is being created before the first request goes out', async () => {
    const created = { id: `${PROJECT_ID}/.conversations/gpt-4o__Draft__2` };
    vi.mocked(createProjectConversation).mockImplementation(async () => {
      expect(onChatCreateStart).toHaveBeenCalledOnce();
      return created as never;
    });
    vi.mocked(saveProjectConversation).mockResolvedValue(created as never);
    const { router } = renderSection();

    await userEvent.click(
      screen.getByRole('button', {
        name: ChatI18nKeys.Placeholder,
      }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/projects/chat/a1b2c3/q4/.conversations/gpt-4o__Draft__2',
      ),
    );
    expect(createProjectConversation).toHaveBeenCalledOnce();
  });

  it('still opens the new chat when saving its settings fails, without an error toast', async () => {
    const created = { id: `${PROJECT_ID}/.conversations/gpt-4o__Draft__2` };
    vi.mocked(createProjectConversation).mockResolvedValue(created as never);
    vi.mocked(saveProjectConversation).mockRejectedValue(new Error('save'));
    const { router } = renderSection();

    await userEvent.click(
      screen.getByRole('button', {
        name: ChatI18nKeys.Placeholder,
      }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/projects/chat/a1b2c3/q4/.conversations/gpt-4o__Draft__2',
      ),
    );
    expect(showNotification).not.toHaveBeenCalled();
    expect(composerMenus.seedSkillMentions).not.toHaveBeenCalled();
    expect(onChatCreateFailed).not.toHaveBeenCalled();
  });

  it('reports a full project and stays on the page', async () => {
    vi.mocked(createProjectConversation).mockRejectedValue(
      new ResponseError(
        new Response(JSON.stringify({ code: 'project-storage-full' }), {
          status: 413,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    const { router } = renderSection();

    await userEvent.click(
      screen.getByRole('button', {
        name: ChatI18nKeys.Placeholder,
      }),
    );

    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith(
        expect.objectContaining({ message: ProjectsI18nKeys.ChatsStorageFull }),
      ),
    );
    expect(router.state.location.pathname).toBe('/projects/view/a1b2c3/q4');
    expect(composerMenus.seedSkillMentions).toHaveBeenCalledWith(
      'Draft an article',
      [{ id: 'skills/a1b2c3/tone' }],
    );
    expect(onChatCreateStart).toHaveBeenCalledOnce();
    expect(onChatCreateFailed).toHaveBeenCalledOnce();
  });

  it('shows the chats without the input or row menus when read-only', async () => {
    renderSection(false);

    expect(
      await screen.findByRole('button', {
        name: ProjectsI18nKeys.ChatsOpenLabelNoAuthor,
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', {
        name: ChatI18nKeys.Placeholder,
      }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: ProjectsI18nKeys.ChatsMoreActions }),
    ).toBeNull();
  });

  it('gives a shared editor the input and the row menu of a chat the owner started', async () => {
    vi.mocked(listProjectConversations).mockResolvedValue({
      items: [
        {
          id: CHAT_ID,
          name: 'gpt-4o__Old__1',
          title: 'Old title',
          author: 'jane.owner',
          isUnread: false,
        },
      ],
    });
    renderSection(true);

    expect(
      await screen.findByRole('button', {
        name: ProjectsI18nKeys.ChatsMoreActions,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: ChatI18nKeys.Placeholder }),
    ).toBeTruthy();
  });

  it('shows separate empty states in the Outputs and Chats sections', async () => {
    vi.mocked(listProjectConversations).mockResolvedValue({
      items: [],
    });
    renderSection(
      true,
      <ProjectOutputs items={[]} onOpenOutput={vi.fn()} isEmptyStateShown />,
    );

    const outputs = screen.getByRole('region', { name: 'Outputs' });
    const chats = await screen.findByRole('region', {
      name: ProjectsI18nKeys.ChatsTitle,
    });

    expect(within(outputs).getByText('No outputs yet')).toBeTruthy();
    expect(
      within(chats).getByRole('heading', { name: ProjectsI18nKeys.ChatsTitle }),
    ).toBeTruthy();
    expect(
      (await within(chats).findAllByText(ProjectsI18nKeys.ChatsEmpty)).length,
    ).toBeGreaterThan(0);
    expect(
      within(chats).getAllByText(ProjectsI18nKeys.ChatsEmptyDescription).length,
    ).toBeGreaterThan(0);
  });

  it('shows the read-only Chats empty state even with an output', async () => {
    vi.mocked(listProjectConversations).mockResolvedValue({ items: [] });
    renderSection(
      false,
      <ProjectOutputs
        items={[{ name: 'summary.pdf', contentType: 'application/pdf' }]}
        onOpenOutput={vi.fn()}
        isEmptyStateShown
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Preview summary.pdf' }),
    ).toBeTruthy();
    expect(
      (
        await screen.findAllByText(
          ProjectsI18nKeys.ChatsEmptyReadOnlyDescription,
        )
      ).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByText(ProjectsI18nKeys.ChatsEmptyDescription),
    ).toBeNull();
  });

  it('renames a chat from its row menu', async () => {
    vi.mocked(renameProjectConversation).mockResolvedValue({
      name: 'Login article',
    });
    renderSection();

    await userEvent.click(
      await screen.findByRole('button', {
        name: ProjectsI18nKeys.ChatsMoreActions,
      }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: ButtonsI18nKeys.Rename }),
    );
    const input = await screen.findByLabelText(
      ProjectsI18nKeys.ChatsRenameInputLabel,
    );
    await userEvent.clear(input);
    /* Save stays disabled for an empty name, so Enter is what surfaces the error. */
    expect(
      (
        screen.getByRole('button', {
          name: ButtonsI18nKeys.Save,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    await userEvent.type(input, '{Enter}');
    expect(
      await screen.findByText(ProjectsI18nKeys.ChatsRenameEmpty),
    ).toBeTruthy();
    expect(renameProjectConversation).not.toHaveBeenCalled();

    await userEvent.type(input, ' Login article ');
    await userEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Save }),
    );

    await waitFor(() =>
      expect(renameProjectConversation).toHaveBeenCalledWith(
        CHAT_ID,
        'Login article',
      ),
    );
  });

  it('returns focus to the row menu trigger when the delete dialog is cancelled', async () => {
    renderSection();

    const trigger = await screen.findByRole('button', {
      name: ProjectsI18nKeys.ChatsMoreActions,
    });
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    );
    await screen.findByRole('dialog', {
      name: ProjectsI18nKeys.ChatsDeleteConfirmTitle,
    });
    await userEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Cancel }),
    );

    // eslint-disable-next-line testing-library/no-node-access -- focus restoration has no query; the focused element is the assertion
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('deletes a chat after confirmation', async () => {
    vi.mocked(deleteProjectConversation).mockResolvedValue(undefined);
    renderSection();

    await userEvent.click(
      await screen.findByRole('button', {
        name: ProjectsI18nKeys.ChatsMoreActions,
      }),
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: ProjectsI18nKeys.ChatsDeleteConfirmTitle,
    });
    await userEvent.click(
      screen.getAllByRole('button', { name: ButtonsI18nKeys.Delete }).at(-1) ??
        dialog,
    );

    await waitFor(() =>
      expect(deleteProjectConversation).toHaveBeenCalledWith(CHAT_ID),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', {
          name: ProjectsI18nKeys.ChatsOpenLabelNoAuthor,
        }),
      ).toBeNull(),
    );
  });
});
