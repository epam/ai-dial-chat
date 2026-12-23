import {
  ProjectSource,
  UnpublishOutcome,
  PublishHistoryEntryDtoEntityTypeEnum,
  ResponseError,
  OnboardingHintPage,
  OnboardingHintTarget,
  type ProjectDetailsDto,
  type PublishHistoryEntryDto,
} from '@epam/ai-dial-chat-api-client';
import { triggerBrowserDownload } from '@epam/ai-dial-chat-hooks/utils';
import { ONBOARDING_START_DELAY_MS } from '@epam/ai-dial-onboarding-tour';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OnboardingHints from '../../../components/OnboardingHints/OnboardingHints';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  CatalogI18nKeys,
  NotFoundI18nKeys,
  ProjectsI18nKeys,
  PublishI18nKeys,
} from '../../../constants/translation-keys';
import {
  useAppConfig as useAppConfigMock,
  useFeatureFlag as useFeatureFlagMock,
} from '../../../context/tests/app-config-context-mock';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import {
  previewResolvers,
  withPreviewCanvas,
} from '../../../hooks/projects/tests/project-preview-test-helpers';
import { listProjectConversations } from '../../../server-api/project-conversations.api';
import {
  deleteProject,
  downloadProjectArchive,
  getProject,
  listProjectArtifacts,
  watchProjects,
} from '../../../server-api/projects.api';
import {
  getCatalogPublishHistory,
  getCatalogUnpublishAccess,
  unpublishCatalogEntity,
} from '../../../server-api/publish.api';
import {
  discardSharedCatalogItem,
  getShareRecipientsCount,
  revokeSharedAccess,
} from '../../../server-api/share.api';
import { StorageKey } from '../../../types/storage-key';
import ProjectViewPage from '../ProjectViewPage';

vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
const showNotificationMock = vi.fn();
vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => createNotificationContextValue(showNotificationMock),
}));
const userConfig = vi.hoisted(() => ({
  pinnedProjectIds: [] as string[],
  setPinnedProject: vi.fn(async () => undefined),
  replacePinnedProjectId: vi.fn(),
}));
vi.mock('../../../context/UserConfigContext', () => ({
  useUserConfig: () => userConfig,
}));
vi.mock('../../../server-api/share.api', () => ({
  discardSharedCatalogItem: vi.fn(),
  revokeSharedAccess: vi.fn(),
  getShareRecipientsCount: vi.fn(async () => ({
    itemId: 'projects/owner/q4',
    recipientsCount: 1,
  })),
}));
vi.mock('../../../server-api/projects.api', () => ({
  getProject: vi.fn(),
  deleteProject: vi.fn(),
  downloadProjectArchive: vi.fn(),
  listProjectArtifacts: vi.fn(),
  watchProjects: vi.fn(),
}));
const session = vi.hoisted(() => ({ user: { isAdmin: false } }));
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => session,
}));
const orgUnits = vi.hoisted(() => ({
  status: 'idle',
  hasAdminAccess: false,
  ensureUnits: vi.fn(),
  refreshUnits: vi.fn(),
  canApprovePublicationsAt: vi.fn((_path: string) => false),
  isInsideOrgUnit: vi.fn((_path: string) => false),
}));
vi.mock('../../../context/OrgUnitsContext', () => ({
  useOrgUnitsContext: () => orgUnits,
}));
/* The page's unpublish lookup goes through `publishApiClient`; the named exports are the same mocks. */
const publishMocks = vi.hoisted(() => ({
  getCatalogPublishHistory: vi.fn(),
  getCatalogUnpublishAccess: vi.fn(),
}));
vi.mock('../../../server-api/publish.api', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../server-api/publish.api')>();
  return {
    ...actual,
    ...publishMocks,
    publishApiClient: { ...actual.publishApiClient, ...publishMocks },
    unpublishCatalogEntity: vi.fn(),
  };
});
vi.mock('../../../server-api/project-conversations.api', () => ({
  listProjectConversations: vi.fn(),
  markProjectConversationViewed: vi.fn(),
}));
vi.mock('@epam/ai-dial-chat-hooks/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-hooks/utils')>()),
  triggerBrowserDownload: vi.fn(
    async (_response: Response, name: string) => name,
  ),
}));
vi.mock('../../../hooks/attachment/useAttachmentCanvasResolvers', async () => {
  const { previewCanvasResolvers: stub } =
    await import('../../../hooks/projects/tests/project-preview-test-helpers');
  return { useAttachmentCanvasResolvers: () => stub };
});
vi.mock(
  '../../../components/PublishProjectPanelContainer/PublishProjectPanelContainer',
  () => ({
    default: ({ isOpen, projectId }: { isOpen: boolean; projectId: string }) =>
      isOpen ? (
        <div role="dialog" aria-label="publish">
          {projectId}
        </div>
      ) : (
        <span>publish panel mounted</span>
      ),
  }),
);
vi.mock(
  '../../../components/ProjectConversationsSection/ProjectConversationsSection',
  () => ({
    default: ({
      projectId,
      canEdit,
      conversations,
      onConversationDeleted,
      onChatCreateStart,
      onChatCreateFailed,
      outputs,
    }: {
      projectId: string;
      canEdit: boolean;
      conversations: { items: { title: string; isUnread?: boolean }[] };
      onConversationDeleted?: () => void;
      onChatCreateStart?: () => void;
      onChatCreateFailed?: () => void;
      outputs?: ReactNode;
    }) => (
      <>
        <p>{`chats of ${projectId}, editable: ${String(canEdit)}`}</p>
        {outputs}
        <ul aria-label="chat rows">
          {conversations.items.map((item) => (
            <li key={item.title}>
              {`${item.title}${item.isUnread ? ' (unread)' : ''}`}
            </li>
          ))}
        </ul>
        <button type="button" onClick={onConversationDeleted}>
          delete a chat
        </button>
        <button type="button" onClick={onChatCreateStart}>
          start chat create
        </button>
        <button type="button" onClick={onChatCreateFailed}>
          fail chat create
        </button>
      </>
    ),
  }),
);
vi.mock('../../../components/ProjectShareOverlay/ProjectShareOverlay', () => ({
  default: ({ projectId }: { projectId: string }) => (
    <div role="dialog" aria-label="share">
      {projectId}
    </div>
  ),
}));

const PROJECT_ID = 'projects/a1b2c3/marketing/q4';

const details = (
  extra: Partial<ProjectDetailsDto> = {},
): ProjectDetailsDto => ({
  id: PROJECT_ID,
  name: 'q4',
  bucket: 'a1b2c3',
  path: 'marketing/q4',
  parentPath: 'marketing',
  source: ProjectSource.Personal,
  description: 'About Q4',
  instructions: '',
  contextFiles: [{ name: 'tickets.csv', size: 2048 }],
  etag: '"e1"',
  contentVersion: '"cv1"',
  conversationCount: 0,
  canEdit: true,
  canManage: true,
  ...extra,
});

const READY_CONFIG = {
  status: 'ready',
  config: { projectContextTotalMaxBytes: 10_485_760, onboardingHints: [] },
};

const renderAt = (
  path = '/projects/view/a1b2c3/marketing/q4',
  withOnboarding = false,
) => {
  const page = withOnboarding ? (
    <>
      <main id="main-content">
        <ProjectViewPage />
      </main>
      <OnboardingHints />
    </>
  ) : (
    <ProjectViewPage />
  );
  const router = createMemoryRouter(
    [
      { path: '/projects/view/:bucket/*', element: page },
      { path: '/projects/edit/:bucket/*', element: <p>edit page</p> },
      { path: '/projects', element: <p>projects list</p> },
    ],
    { initialEntries: [path] },
  );
  render(withPreviewCanvas(<RouterProvider router={router} />));
  return { router };
};

const openMenu = async () => {
  await userEvent.click(
    (
      await screen.findAllByRole('button', {
        name: ButtonsI18nKeys.MoreActions,
      })
    )[0],
  );
  return screen.findByRole('menu');
};

const openUnpublishMenuItem = async () =>
  within(await openMenu()).findByRole('menuitem', {
    name: ButtonsI18nKeys.Unpublish,
  });

if (!document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

describe('ProjectViewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userConfig.pinnedProjectIds = [];
    useAppConfigMock.mockReturnValue(READY_CONFIG);
    useFeatureFlagMock.mockReturnValue(true);
    vi.mocked(getProject).mockResolvedValue(details());
    /* Without a stream the page behaves as on a Core without project events. */
    vi.mocked(watchProjects).mockRejectedValue(new Error('no watch'));
    vi.mocked(listProjectConversations).mockResolvedValue({
      items: [],
    });
    vi.mocked(listProjectArtifacts).mockResolvedValue({ items: [] });
    session.user.isAdmin = false;
    orgUnits.status = 'idle';
    orgUnits.canApprovePublicationsAt.mockImplementation(() => false);
    orgUnits.isInsideOrgUnit.mockImplementation(() => false);
    vi.mocked(getCatalogPublishHistory).mockResolvedValue([]);
  });

  it('renders NotFound without a request when the flag is off', () => {
    useFeatureFlagMock.mockReturnValue(false);
    renderAt();

    expect(screen.getByText(NotFoundI18nKeys.Title)).toBeTruthy();
    expect(getProject).not.toHaveBeenCalled();
  });

  it('loads the project named by the route and renders it', async () => {
    renderAt();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'q4' }),
    ).toBeTruthy();
    expect(screen.getByText('About Q4')).toBeTruthy();
    expect(getProject).toHaveBeenCalledWith(PROJECT_ID, {
      signal: expect.any(AbortSignal),
    });
  });

  it('shows all twenty project chats rather than the pinned sidebar preview', async () => {
    const items = Array.from({ length: 20 }, (_, index) => ({
      id: `${PROJECT_ID}/.conversations/c${index + 1}`,
      name: `c${index + 1}`,
      title: `Chat ${index + 1}`,
      isUnread: false,
    }));
    vi.mocked(listProjectConversations).mockResolvedValue({ items });

    renderAt();

    await screen.findByText('Chat 20');
    const list = screen.getByRole('list', { name: 'chat rows' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(20);
  });

  it('shows the not-found state for an unsafe route without a request', () => {
    renderAt('/projects/view/a1b2c3/../x');

    expect(screen.getByText(ProjectsI18nKeys.ViewNotFound)).toBeTruthy();
    expect(getProject).not.toHaveBeenCalled();
  });

  it('shows the not-found state for a missing project', async () => {
    vi.mocked(getProject).mockRejectedValue(
      new ResponseError(new Response(null, { status: 404 })),
    );
    renderAt();

    expect(await screen.findByText(ProjectsI18nKeys.ViewNotFound)).toBeTruthy();
  });

  it('explains lost access to a shared project and offers only the way back', async () => {
    vi.mocked(getProject).mockRejectedValue(
      new ResponseError(new Response(null, { status: 403 })),
    );
    const { router } = renderAt();

    expect(
      (await screen.findAllByText(ProjectsI18nKeys.ViewAccessDenied)).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(ProjectsI18nKeys.ViewAccessDeniedDescription),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: ButtonsI18nKeys.Retry }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: ProjectsI18nKeys.ViewBrowseProjects }),
    );
    expect(router.state.location.pathname).toBe('/projects');
  });

  it('opens a shared project read-only: Pin and Download only', async () => {
    vi.mocked(getProject).mockResolvedValue(
      details({
        source: ProjectSource.Shared,
        canEdit: false,
        canManage: false,
      }),
    );
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    expect(
      screen.queryByRole('button', { name: ButtonsI18nKeys.Edit }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: ButtonsI18nKeys.Publish }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: ButtonsI18nKeys.Pin }),
    ).toBeTruthy();
    const menu = await openMenu();
    expect(
      within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    ).toBeNull();
    expect(
      within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Share }),
    ).toBeNull();
    expect(
      within(menu).queryByRole('menuitem', {
        name: ButtonsI18nKeys.RevokeAccess,
      }),
    ).toBeNull();
    expect(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Download }),
    ).toBeTruthy();
  });

  it('removes a shared project from the list after confirmation and returns to the list', async () => {
    vi.mocked(getProject).mockResolvedValue(
      details({
        source: ProjectSource.Shared,
        canEdit: false,
        canManage: false,
      }),
    );
    vi.mocked(discardSharedCatalogItem).mockResolvedValue({ success: true });
    const { router } = renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();
    await userEvent.click(
      within(menu).getByRole('menuitem', {
        name: ButtonsI18nKeys.RemoveFromMyList,
      }),
    );
    expect(discardSharedCatalogItem).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', {
      name: ButtonsI18nKeys.RemoveFromMyList,
    });
    await userEvent.click(
      within(dialog).getByRole('button', {
        name: ButtonsI18nKeys.RemoveFromMyList,
      }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/projects'),
    );
    expect(discardSharedCatalogItem).toHaveBeenCalledOnce();
    expect(discardSharedCatalogItem).toHaveBeenCalledWith(PROJECT_ID);
    expect(userConfig.setPinnedProject).toHaveBeenCalledWith(PROJECT_ID, false);
  });

  it('stays on the project when removing a shared project fails', async () => {
    vi.mocked(getProject).mockResolvedValue(
      details({
        source: ProjectSource.Shared,
        canEdit: false,
        canManage: false,
      }),
    );
    vi.mocked(discardSharedCatalogItem).mockRejectedValue(new Error('403'));
    const { router } = renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();
    await userEvent.click(
      within(menu).getByRole('menuitem', {
        name: ButtonsI18nKeys.RemoveFromMyList,
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: ButtonsI18nKeys.RemoveFromMyList,
    });
    await userEvent.click(
      within(dialog).getByRole('button', {
        name: ButtonsI18nKeys.RemoveFromMyList,
      }),
    );

    await waitFor(() => expect(showNotificationMock).toHaveBeenCalled());
    expect(router.state.location.pathname).toBe(
      '/projects/view/a1b2c3/marketing/q4',
    );
    expect(userConfig.setPinnedProject).not.toHaveBeenCalled();
  });

  it('revokes access after confirmation without removing the owner project or its pin', async () => {
    vi.mocked(revokeSharedAccess).mockResolvedValue({ success: true });
    const { router } = renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });
    const path = router.state.location.pathname;
    await userEvent.click(
      within(await openMenu()).getByRole('menuitem', {
        name: ButtonsI18nKeys.RevokeAccess,
      }),
    );
    expect(revokeSharedAccess).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', {
      name: CatalogI18nKeys.DetailsRevokeShareConfirmTitle,
    });
    await userEvent.click(
      within(dialog).getByRole('button', {
        name: ButtonsI18nKeys.RevokeAccess,
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: CatalogI18nKeys.DetailsRevokeShareConfirmTitle,
        }),
      ).toBeNull(),
    );
    expect(revokeSharedAccess).toHaveBeenCalledWith(PROJECT_ID);
    vi.mocked(getShareRecipientsCount).mockResolvedValue({
      itemId: 'projects/owner/q4',
      recipientsCount: 0,
    });
    expect(
      within(await openMenu()).queryByRole('menuitem', {
        name: ButtonsI18nKeys.RevokeAccess,
      }),
    ).toBeNull();
    expect(router.state.location.pathname).toBe(path);
    expect(userConfig.setPinnedProject).not.toHaveBeenCalled();
    expect(deleteProject).not.toHaveBeenCalled();
  });

  it('offers Delete and not Remove from My List for an owned project', async () => {
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();

    expect(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    ).toBeTruthy();
    expect(
      within(menu).queryByRole('menuitem', {
        name: ButtonsI18nKeys.RemoveFromMyList,
      }),
    ).toBeNull();
  });

  it('lets a shared editor edit and chat but not publish, share or delete', async () => {
    vi.mocked(getProject).mockResolvedValue(
      details({
        source: ProjectSource.Shared,
        canEdit: true,
        canManage: false,
      }),
    );
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    expect(
      screen.getByRole('button', { name: ButtonsI18nKeys.Edit }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: ButtonsI18nKeys.Publish }),
    ).toBeNull();
    expect(
      screen.getByText(`chats of ${PROJECT_ID}, editable: true`),
    ).toBeTruthy();
    const menu = await openMenu();
    expect(
      within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    ).toBeNull();
    expect(
      within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Share }),
    ).toBeNull();
    expect(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Download }),
    ).toBeTruthy();
  });

  it('pins the project through the user config', async () => {
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    await userEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Pin }),
    );

    expect(userConfig.setPinnedProject).toHaveBeenCalledWith(PROJECT_ID, true);
  });

  it('shows the pinned state from the user config', async () => {
    userConfig.pinnedProjectIds = [PROJECT_ID];
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    expect(
      screen.getByRole('button', { name: ButtonsI18nKeys.Unpin }),
    ).toBeTruthy();
  });

  it('downloads the project archive', async () => {
    vi.mocked(downloadProjectArchive).mockResolvedValue(new Response('zip'));
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Download }),
    );

    await waitFor(() =>
      expect(downloadProjectArchive).toHaveBeenCalledWith(PROJECT_ID),
    );
  });

  it('navigates to the edit page from Edit', async () => {
    const { router } = renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    await userEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Edit }),
    );

    expect(router.state.location.pathname).toBe(
      '/projects/edit/a1b2c3/marketing/q4',
    );
  });

  it('opens the share overlay for the owner', async () => {
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    await userEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Share }),
    );
    expect(screen.getByRole('dialog', { name: 'share' }).textContent).toBe(
      PROJECT_ID,
    );
  });

  it('does not offer Publish until project publishing is supported', async () => {
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    expect(screen.queryByText('publish panel mounted')).toBeNull();
    expect(
      screen.queryByRole('button', { name: ButtonsI18nKeys.Publish }),
    ).toBeNull();
    const menu = await openMenu();
    expect(
      within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Publish }),
    ).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'publish' })).toBeNull();
  });

  describe('unpublish', () => {
    const historyEntry = (folderPath: string): PublishHistoryEntryDto => ({
      entityId: PROJECT_ID,
      entityType: PublishHistoryEntryDtoEntityTypeEnum.Project,
      folderPath,
      version: '',
      publishedAt: '2026-11-01T10:00:00Z',
      publishedBy: 'Owner',
      publishCredentials: false,
    });

    const givenPublicCopy = () =>
      vi.mocked(getProject).mockResolvedValue(
        details({
          id: 'projects/public/Data/q4',
          bucket: 'public',
          path: 'Data/q4',
          source: ProjectSource.Organization,
          canEdit: false,
          canManage: false,
        }),
      );

    it('shows neither Publish nor Unpublish on a public copy until the publish state settles', async () => {
      let resolveAccess!: (access: { canUnpublish: boolean }) => void;
      givenPublicCopy();
      vi.mocked(getCatalogUnpublishAccess).mockReturnValue(
        new Promise((resolve) => {
          resolveAccess = resolve;
        }),
      );
      renderAt('/projects/view/public/Data/q4');
      await screen.findByRole('heading', { level: 1, name: 'q4' });

      const menu = await openMenu();
      expect(
        within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Publish }),
      ).toBeNull();
      expect(
        within(menu).queryByRole('menuitem', {
          name: ButtonsI18nKeys.Unpublish,
        }),
      ).toBeNull();

      resolveAccess({ canUnpublish: true });
      expect(
        await within(menu).findByRole('menuitem', {
          name: ButtonsI18nKeys.Unpublish,
        }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: ButtonsI18nKeys.Publish }),
      ).toBeNull();
    });

    it('keeps Publish disabled on a personal project that has a published copy', async () => {
      vi.mocked(getCatalogPublishHistory).mockResolvedValue([
        historyEntry('Organization/Data'),
      ]);
      renderAt();
      await screen.findByRole('heading', { level: 1, name: 'q4' });
      const menu = await openMenu();

      expect(
        within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Publish }),
      ).toBeNull();
      expect(
        within(menu).queryByRole('menuitem', {
          name: ButtonsI18nKeys.Unpublish,
        }),
      ).toBeNull();
      expect(getCatalogPublishHistory).not.toHaveBeenCalled();
    });

    it('keeps Publish disabled for the owner of an unpublished project', async () => {
      renderAt();
      await screen.findByRole('heading', { level: 1, name: 'q4' });
      const menu = await openMenu();

      expect(
        within(menu).queryByRole('menuitem', { name: ButtonsI18nKeys.Publish }),
      ).toBeNull();
      expect(
        within(menu).queryByRole('menuitem', {
          name: ButtonsI18nKeys.Unpublish,
        }),
      ).toBeNull();
    });

    it('offers neither to a shared editor', async () => {
      vi.mocked(getProject).mockResolvedValue(
        details({
          source: ProjectSource.Shared,
          canEdit: true,
          canManage: false,
        }),
      );
      renderAt();
      await screen.findByRole('button', { name: ButtonsI18nKeys.Edit });

      expect(
        screen.queryByRole('button', { name: ButtonsI18nKeys.Publish }),
      ).toBeNull();
      expect(
        screen.queryByRole('button', { name: ButtonsI18nKeys.Unpublish }),
      ).toBeNull();
      expect(getCatalogPublishHistory).not.toHaveBeenCalled();
    });

    it('offers Unpublish on a public copy to an administrator', async () => {
      session.user.isAdmin = true;
      givenPublicCopy();
      renderAt('/projects/view/public/Data/q4');

      expect(await openUnpublishMenuItem()).toBeTruthy();
      expect(getCatalogUnpublishAccess).not.toHaveBeenCalled();
    });

    it('confirms and requests unpublish of the project from its folder', async () => {
      session.user.isAdmin = true;
      givenPublicCopy();
      orgUnits.status = 'ready';
      orgUnits.canApprovePublicationsAt.mockImplementation(() => true);
      orgUnits.isInsideOrgUnit.mockImplementation(() => true);
      vi.mocked(unpublishCatalogEntity).mockResolvedValue({} as never);
      renderAt('/projects/view/public/Data/q4');

      await userEvent.click(await openUnpublishMenuItem());
      const dialog = await screen.findByRole('dialog', {
        name: ProjectsI18nKeys.UnpublishConfirmTitle,
      });
      expect(
        within(dialog).getByText(PublishI18nKeys.UnpublishConfirmMessageDirect),
      ).toBeTruthy();
      await userEvent.click(
        within(dialog).getByRole('button', { name: ButtonsI18nKeys.Unpublish }),
      );

      await waitFor(() =>
        expect(unpublishCatalogEntity).toHaveBeenCalledWith(
          'project',
          'projects/public/Data/q4',
          { folderPath: 'Data' },
        ),
      );
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', {
            name: ProjectsI18nKeys.UnpublishConfirmTitle,
          }),
        ).toBeNull(),
      );
    });

    const openUnpublishDialog = async () => {
      renderAt('/projects/view/public/Data/q4');
      await userEvent.click(await openUnpublishMenuItem());
      return screen.findByRole('dialog', {
        name: ProjectsI18nKeys.UnpublishConfirmTitle,
      });
    };

    it('keeps the request copy for a publisher who approves nothing', async () => {
      givenPublicCopy();
      vi.mocked(getCatalogUnpublishAccess).mockResolvedValue({
        canUnpublish: true,
      });

      const dialog = await openUnpublishDialog();

      expect(
        within(dialog).getByText(ProjectsI18nKeys.UnpublishConfirmMessage),
      ).toBeTruthy();
      expect(
        within(dialog).queryByText(
          PublishI18nKeys.UnpublishConfirmMessageDirect,
        ),
      ).toBeNull();
    });

    it('shows the direct copy to a unit approver of the folder', async () => {
      givenPublicCopy();
      vi.mocked(getCatalogUnpublishAccess).mockResolvedValue({
        canUnpublish: true,
      });
      orgUnits.status = 'ready';
      orgUnits.canApprovePublicationsAt.mockImplementation((path) =>
        path.startsWith('Data'),
      );
      orgUnits.isInsideOrgUnit.mockImplementation((path) =>
        path.startsWith('Data'),
      );

      const dialog = await openUnpublishDialog();

      expect(
        within(dialog).getByText(PublishI18nKeys.UnpublishConfirmMessageDirect),
      ).toBeTruthy();
      expect(orgUnits.refreshUnits).toHaveBeenCalled();
    });

    it('keeps the request copy for an administrator on a folder outside every org unit', async () => {
      session.user.isAdmin = true;
      givenPublicCopy();
      orgUnits.status = 'ready';
      orgUnits.canApprovePublicationsAt.mockImplementation(() => true);
      orgUnits.isInsideOrgUnit.mockImplementation(() => false);

      const dialog = await openUnpublishDialog();

      expect(
        within(dialog).queryByText(
          PublishI18nKeys.UnpublishConfirmMessageDirect,
        ),
      ).toBeNull();
    });

    it('leaves for the projects list after a removal', async () => {
      session.user.isAdmin = true;
      givenPublicCopy();
      vi.mocked(unpublishCatalogEntity).mockResolvedValue({
        outcome: UnpublishOutcome.Removed,
      } as never);

      const dialog = await openUnpublishDialog();
      await userEvent.click(
        within(dialog).getByRole('button', { name: ButtonsI18nKeys.Unpublish }),
      );

      expect(await screen.findByText('projects list')).toBeTruthy();
    });

    it('stays on the project after a request', async () => {
      session.user.isAdmin = true;
      givenPublicCopy();
      vi.mocked(unpublishCatalogEntity).mockResolvedValue({
        outcome: UnpublishOutcome.Requested,
      } as never);

      const dialog = await openUnpublishDialog();
      await userEvent.click(
        within(dialog).getByRole('button', { name: ButtonsI18nKeys.Unpublish }),
      );

      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', {
            name: ProjectsI18nKeys.UnpublishConfirmTitle,
          }),
        ).toBeNull(),
      );
      expect(screen.queryByText('projects list')).toBeNull();
      expect(
        screen.getByRole('heading', { level: 1, name: 'q4' }),
      ).toBeTruthy();
    });
  });

  it('deletes after confirmation with the loaded contentVersion and returns to the list', async () => {
    vi.mocked(deleteProject).mockResolvedValue(undefined);
    const { router } = renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: ButtonsI18nKeys.Delete,
    });
    await userEvent.click(
      within(dialog).getByRole('button', { name: ButtonsI18nKeys.Delete }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/projects'),
    );
    expect(deleteProject).toHaveBeenCalledWith(PROJECT_ID, '"cv1"');
  });

  it('confirms the delete of a project without chats in a side panel with the catalog copy', async () => {
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    );
    const drawer = await screen.findByRole('dialog', {
      name: ButtonsI18nKeys.Delete,
    });

    expect(
      within(drawer)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      CatalogI18nKeys.DetailsDeleteConsequenceSharedConfigurations,
      CatalogI18nKeys.DetailsDeleteConsequenceUsersLoseAccess,
      BasicI18nKeys.ConsequenceCannotBeUndone,
    ]);
  });

  it('says first that the project chats are deleted with it', async () => {
    vi.mocked(getProject).mockResolvedValue(details({ conversationCount: 2 }));
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    );
    const drawer = await screen.findByRole('dialog', {
      name: ButtonsI18nKeys.Delete,
    });

    expect(
      within(drawer)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      ProjectsI18nKeys.ActionsDeleteChatsConsequence,
      CatalogI18nKeys.DetailsDeleteConsequenceSharedConfigurations,
      CatalogI18nKeys.DetailsDeleteConsequenceUsersLoseAccess,
      BasicI18nKeys.ConsequenceCannotBeUndone,
    ]);
  });

  /* The watch is unavailable in this suite, so only the re-read on open can see chats changed since load. */
  it.each([
    ['names the chats created since the page loaded', 0, 1, true],
    ['leaves out the chats line once the only chat was deleted', 1, 0, false],
  ])(
    '%s in the delete confirmation without a watch',
    async (_name, loadedCount, currentCount, hasChatsLine) => {
      vi.mocked(getProject)
        .mockResolvedValueOnce(details({ conversationCount: loadedCount }))
        .mockResolvedValue(details({ conversationCount: currentCount }));
      renderAt();
      await screen.findByRole('heading', { level: 1, name: 'q4' });

      const menu = await openMenu();
      await userEvent.click(
        within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
      );
      const drawer = await screen.findByRole('dialog', {
        name: ButtonsI18nKeys.Delete,
      });

      expect(getProject).toHaveBeenCalledTimes(2);
      await waitFor(() =>
        expect(
          within(drawer)
            .getAllByRole('listitem')
            .some(
              (item) =>
                item.textContent ===
                ProjectsI18nKeys.ActionsDeleteChatsConsequence,
            ),
        ).toBe(hasChatsLine),
      );
    },
  );

  it('fills the main column with the project chats', async () => {
    renderAt();

    expect(
      await screen.findByText(`chats of ${PROJECT_ID}, editable: true`),
    ).toBeTruthy();
    expect(
      screen.getByRole('region', { name: ProjectsI18nKeys.ViewMainContent }),
    ).toBeTruthy();
  });

  describe('context file preview', () => {
    const getCanvas = () => screen.getByLabelText('canvas');
    const findFileRow = () =>
      screen.findByRole('treeitem', { name: 'tickets.csv' });

    it('opens a context file in the canvas through the project file locator, not as a download', async () => {
      renderAt();

      const row = await findFileRow();
      await userEvent.click(within(row).getByText('tickets.csv'));

      await waitFor(() =>
        expect(getCanvas().textContent).toBe(`${PROJECT_ID}::tickets.csv`),
      );
      await waitFor(() =>
        expect(previewResolvers.resolveOoxmlContent).toHaveBeenCalledOnce(),
      );
      expect(
        previewResolvers.resolveOoxmlContent.mock.calls[0][0],
      ).toMatchObject({
        id: 'tickets.csv',
        name: 'tickets.csv',
        url: `${PROJECT_ID}/files/context/tickets.csv`,
      });
      expect(triggerBrowserDownload).not.toHaveBeenCalled();
    });

    it('marks the open file selected', async () => {
      renderAt();
      const row = await findFileRow();
      expect(row.getAttribute('aria-selected')).toBe('false');

      await userEvent.click(within(row).getByText('tickets.csv'));

      await waitFor(() =>
        expect(row.getAttribute('aria-selected')).toBe('true'),
      );
    });

    it.each(['Enter', ' '])(
      'toggles a context-file preview from its tree row with %s',
      async (key) => {
        renderAt();
        const row = await findFileRow();

        fireEvent.keyDown(row, { key });
        await waitFor(() =>
          expect(getCanvas().textContent).toBe(`${PROJECT_ID}::tickets.csv`),
        );
        expect(row.getAttribute('aria-selected')).toBe('true');

        fireEvent.keyDown(row, { key });

        expect(getCanvas().textContent).toBe('closed');
        expect(row.getAttribute('aria-selected')).toBe('false');
      },
    );

    it('stacks the Details panel under the chats while a file is open and restores it when the canvas closes', async () => {
      renderAt();
      const row = await findFileRow();
      const details = screen.getByRole('complementary', {
        name: ProjectsI18nKeys.ViewDetails,
      });
      expect(details.className).toContain('desktop:w-[488px]');

      await userEvent.click(within(row).getByText('tickets.csv'));
      await waitFor(() =>
        expect(details.className).not.toContain('desktop:w-[488px]'),
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'close canvas' }),
      );

      await waitFor(() =>
        expect(details.className).toContain('desktop:w-[488px]'),
      );
    });

    it('closes the canvas when the row of the open file is activated again', async () => {
      renderAt();
      const row = await findFileRow();

      await userEvent.click(within(row).getByText('tickets.csv'));
      await waitFor(() =>
        expect(getCanvas().textContent).toBe(`${PROJECT_ID}::tickets.csv`),
      );
      await userEvent.click(within(row).getByText('tickets.csv'));

      expect(getCanvas().textContent).toBe('closed');
      expect(row.getAttribute('aria-selected')).toBe('false');
    });

    it('previews a file of a shared read-only project', async () => {
      vi.mocked(getProject).mockResolvedValue(
        details({ canEdit: false, canManage: false }),
      );
      renderAt();

      const row = await findFileRow();
      await userEvent.click(within(row).getByText('tickets.csv'));

      await waitFor(() =>
        expect(getCanvas().textContent).toBe(`${PROJECT_ID}::tickets.csv`),
      );
    });
  });

  it('searches both branches and opens a nested output from the Details tree', async () => {
    vi.mocked(listProjectArtifacts).mockResolvedValue({
      items: [
        { name: 'tickets.xlsx', path: 'analysis/tickets.xlsx', updatedAt: 1 },
        { name: 'notes.pdf', path: 'analysis/notes.pdf', updatedAt: 0 },
      ],
    });
    renderAt();

    const tree = await screen.findByRole('tree', {
      name: ProjectsI18nKeys.ViewProjectFiles,
    });
    const search = screen.getByRole('textbox', {
      name: ProjectsI18nKeys.ViewProjectFilesSearch,
    });
    await userEvent.type(search, 'tickets');

    expect(
      within(tree).getByRole('treeitem', { name: 'tickets.csv' }),
    ).toBeTruthy();
    expect(
      within(tree).queryByRole('treeitem', { name: 'notes.pdf' }),
    ).toBeNull();
    const output = await within(tree).findByRole('treeitem', {
      name: 'tickets.xlsx',
    });
    expect(output.getAttribute('aria-level')).toBe('4');
    fireEvent.keyDown(output, { key: 'Enter' });

    await waitFor(() =>
      expect(screen.getByLabelText('canvas').textContent).toBe(
        `${PROJECT_ID}::artifacts/analysis/tickets.xlsx`,
      ),
    );
    expect(output.getAttribute('aria-selected')).toBe('true');
  });

  it('resolves the context-search onboarding hint against the real Details tree search', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.removeItem(StorageKey.SeenOnboardingHints);
    const rectangles = vi
      .spyOn(Element.prototype, 'getClientRects')
      .mockReturnValue([
        { top: 0, left: 0, width: 10, height: 10 },
      ] as unknown as DOMRectList);
    useAppConfigMock.mockReturnValue({
      ...READY_CONFIG,
      config: {
        ...READY_CONFIG.config,
        onboardingHints: [
          {
            id: 'project-file-search',
            target: OnboardingHintTarget.ProjectContextSearch,
            title: 'Find project files',
            description: 'Search the project files tree',
            pages: [OnboardingHintPage.Projects],
          },
        ],
      },
    });

    try {
      renderAt(undefined, true);
      expect(
        await screen.findByRole('textbox', {
          name: ProjectsI18nKeys.ViewProjectFilesSearch,
        }),
      ).toBeTruthy();
      await act(async () => {
        vi.advanceTimersByTime(ONBOARDING_START_DELAY_MS);
      });

      expect(
        screen.getByRole('dialog', { name: 'Find project files' }),
      ).toBeTruthy();
    } finally {
      rectangles.mockRestore();
      vi.useRealTimers();
    }
  });

  it.each([
    { outcome: 'failure', hasError: true, changeFocus: false },
    { outcome: 'success', hasError: false, changeFocus: false },
    {
      outcome: 'failure after moving to search',
      hasError: true,
      changeFocus: true,
    },
  ])(
    'keeps Details retry focus through loading and $outcome',
    async ({ hasError, changeFocus }) => {
      let settleRetry!: () => void;
      const pendingRetry = new Promise<
        Awaited<ReturnType<typeof listProjectArtifacts>>
      >((resolve, reject) => {
        settleRetry = () => {
          if (hasError) reject(new Error('still unavailable'));
          else resolve({ items: [] });
        };
      });
      vi.mocked(listProjectArtifacts)
        .mockRejectedValueOnce(new Error('unavailable'))
        .mockReturnValueOnce(pendingRetry);
      renderAt();
      const detailsPanel = await screen.findByRole('complementary', {
        name: ProjectsI18nKeys.ViewDetails,
      });
      const heading = within(detailsPanel).getByRole('heading', {
        name: ProjectsI18nKeys.ViewProjectFiles,
      });
      await userEvent.click(
        await within(detailsPanel).findByRole('button', {
          name: ButtonsI18nKeys.Retry,
        }),
      );
      await waitFor(() =>
        expect(listProjectArtifacts).toHaveBeenCalledTimes(2),
      );
      expect(
        within(detailsPanel).queryByRole('button', {
          name: ButtonsI18nKeys.Retry,
        }),
      ).toBeNull();
      // eslint-disable-next-line testing-library/no-node-access -- The Details heading must hold keyboard focus while Retry is absent.
      expect(document.activeElement).toBe(heading);

      const search = within(detailsPanel).getByRole('textbox', {
        name: ProjectsI18nKeys.ViewProjectFilesSearch,
      });
      if (changeFocus) await userEvent.click(search);

      await act(async () => {
        settleRetry();
      });
      const retryTarget = hasError
        ? await within(detailsPanel).findByRole('button', {
            name: ButtonsI18nKeys.Retry,
          })
        : heading;
      const expectedFocus = changeFocus ? search : retryTarget;
      await waitFor(() => {
        // eslint-disable-next-line testing-library/no-node-access -- The retry result must preserve focus in the initiating Details section.
        expect(document.activeElement).toBe(expectedFocus);
      });
    },
  );

  describe('outputs', () => {
    const findOutputs = () =>
      screen.findByRole('region', { name: ProjectsI18nKeys.OutputsTitle });
    const outputs = (...names: string[]) => ({
      items: names.map((name, index) => ({
        name: name.slice(name.lastIndexOf('/') + 1),
        path: name,
        updatedAt: names.length - index,
      })),
    });

    it("renders the project's outputs in the main column, newest first", async () => {
      vi.mocked(listProjectArtifacts).mockResolvedValue(
        outputs('summary.md', 'report.pdf'),
      );
      renderAt();

      const region = await findOutputs();

      expect(listProjectArtifacts).toHaveBeenCalledWith(
        PROJECT_ID,
        expect.any(AbortSignal),
      );
      const cards = await within(region).findAllByRole('button', {
        name: ProjectsI18nKeys.ViewOpenFile,
      });
      expect(cards).toHaveLength(2);
      expect(
        within(region).queryByRole('button', { name: /rename|delete/i }),
      ).toBeNull();
    });

    it('shows the Outputs empty state after the project has loaded with no outputs', async () => {
      renderAt();

      const region = await findOutputs();
      expect(
        await within(region).findByText(ProjectsI18nKeys.OutputsEmpty),
      ).toBeTruthy();
      expect(
        within(region).getByText(ProjectsI18nKeys.OutputsEmptyDescription),
      ).toBeTruthy();
      expect(within(region).queryByRole('list')).toBeNull();
    });

    it('announces a failed read and keeps the section and focus through Retry', async () => {
      vi.mocked(listProjectArtifacts)
        .mockRejectedValueOnce(new Error('down'))
        .mockResolvedValue(outputs('report.pdf'));
      renderAt();

      const region = await findOutputs();
      /* The live region, not the visible aria-hidden copy, carries the announcement. */
      expect(
        await within(
          screen.getByRole('region', {
            name: ProjectsI18nKeys.ViewMainContent,
          }),
        ).findByText(ProjectsI18nKeys.OutputsError, {
          selector: '[role="status"]',
        }),
      ).toBeTruthy();

      await userEvent.click(
        await within(region).findByRole('button', {
          name: ButtonsI18nKeys.Retry,
        }),
      );

      expect(
        await within(region).findByRole('button', {
          name: ProjectsI18nKeys.ViewOpenFile,
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('region', { name: ProjectsI18nKeys.OutputsTitle }),
      ).toBe(region);
      // eslint-disable-next-line testing-library/no-node-access -- Focus has no role query.
      expect(document.activeElement).toBe(
        within(region).getByRole('heading', {
          name: ProjectsI18nKeys.OutputsTitle,
        }),
      );
      expect(listProjectArtifacts).toHaveBeenCalledTimes(2);
    });

    it('shows the outputs of a shared read-only project', async () => {
      vi.mocked(getProject).mockResolvedValue(
        details({ canEdit: false, canManage: false }),
      );
      vi.mocked(listProjectArtifacts).mockResolvedValue(outputs('report.pdf'));
      renderAt();

      expect(
        await within(await findOutputs()).findByRole('button', {
          name: ProjectsI18nKeys.ViewOpenFile,
        }),
      ).toBeTruthy();
    });

    it.each(['report.pdf', 'run-1/report.pdf'])(
      'opens output %s through its full artifact locator and selects only its card',
      async (name) => {
        vi.mocked(getProject).mockResolvedValue(
          details({ contextFiles: [{ name: 'report.pdf', size: 10 }] }),
        );
        vi.mocked(listProjectArtifacts).mockResolvedValue(outputs(name));
        renderAt();
        const region = await findOutputs();
        const outputCard = await within(region).findByRole('button', {
          name: ProjectsI18nKeys.ViewOpenFile,
        });
        const detailsPanel = screen.getByRole('complementary', {
          name: ProjectsI18nKeys.ViewDetails,
        });
        const [contextRow] = within(detailsPanel).getAllByRole('treeitem', {
          name: 'report.pdf',
        });

        await userEvent.click(outputCard);

        await waitFor(() =>
          expect(screen.getByLabelText('canvas').textContent).toBe(
            `${PROJECT_ID}::artifacts/${name}`,
          ),
        );
        await waitFor(() =>
          expect(previewResolvers.resolvePdfContent).toHaveBeenCalledOnce(),
        );
        expect(
          previewResolvers.resolvePdfContent.mock.calls[0][0],
        ).toMatchObject({
          name: name.slice(name.lastIndexOf('/') + 1),
          url: `${PROJECT_ID}/files/artifacts/${name}`,
        });
        await waitFor(() =>
          expect(outputCard.getAttribute('aria-pressed')).toBe('true'),
        );
        expect(contextRow.getAttribute('aria-selected')).toBe('false');
        expect(detailsPanel.className).not.toContain('desktop:w-[488px]');
        expect(triggerBrowserDownload).not.toHaveBeenCalled();
      },
    );

    it('keeps previews of equal basenames in different folders distinct', async () => {
      vi.mocked(listProjectArtifacts).mockResolvedValue(
        outputs('run-1/report.pdf', 'run-2/report.pdf'),
      );
      renderAt();
      const region = await findOutputs();
      const cards = await within(region).findAllByRole('button', {
        name: ProjectsI18nKeys.ViewOpenFile,
      });
      expect(cards).toHaveLength(2);
      const [firstCard, secondCard] = cards;

      await userEvent.click(firstCard);
      await waitFor(() =>
        expect(screen.getByLabelText('canvas').textContent).toBe(
          `${PROJECT_ID}::artifacts/run-1/report.pdf`,
        ),
      );
      await userEvent.click(secondCard);
      await waitFor(() =>
        expect(screen.getByLabelText('canvas').textContent).toBe(
          `${PROJECT_ID}::artifacts/run-2/report.pdf`,
        ),
      );
      await waitFor(() =>
        expect(previewResolvers.resolvePdfContent).toHaveBeenCalledTimes(2),
      );
      expect(previewResolvers.resolvePdfContent.mock.calls[1][0]).toMatchObject(
        {
          name: 'report.pdf',
          url: `${PROJECT_ID}/files/artifacts/run-2/report.pdf`,
        },
      );
      await waitFor(() =>
        expect(secondCard.getAttribute('aria-pressed')).toBe('true'),
      );
      expect(firstCard.getAttribute('aria-pressed')).toBe('false');
    });

    it('displays only real filenames for long task output paths and legacy responses', async () => {
      const prefix =
        '3f9c2a7e5b1d4e8f9a6c0d2b7e4f1a85/task/8d2e6b1f4a9c47e3b5d0f8a2c6e91b47';
      vi.mocked(listProjectArtifacts).mockResolvedValue({
        items: [
          { name: `${prefix}/work/test_presentation.json` },
          {
            name: 'test_presentation.pptx',
            path: `${prefix}/outputs/r1/test_presentation.pptx`,
          },
        ],
      });
      renderAt();
      const region = await findOutputs();
      expect(
        await within(region).findAllByText('test_presentation'),
      ).toHaveLength(2);
      expect(
        within(region).queryByText(`${prefix}/work/test_presentation`),
      ).toBeNull();
    });

    it('downloads an output from its card through the artifact route without opening it', async () => {
      vi.mocked(listProjectArtifacts).mockResolvedValue(outputs('report.pdf'));
      const anchorClick = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      renderAt();
      const region = await findOutputs();

      await userEvent.click(
        await within(region).findByRole('button', {
          name: ProjectsI18nKeys.CreateContextDownload,
        }),
      );

      expect(anchorClick).toHaveBeenCalledOnce();
      const anchor = anchorClick.mock.contexts[0] as HTMLAnchorElement;
      expect(anchor.getAttribute('href')).toBe(
        `/api/v1/projects/${encodeURIComponent(PROJECT_ID)}/artifacts/report.pdf`,
      );
      expect(anchor.download).toBe('report.pdf');
      expect(screen.getByLabelText('canvas').textContent).toBe('closed');
      anchorClick.mockRestore();
    });
  });

  it('reloads the project when a delete loses to a concurrent change', async () => {
    vi.mocked(deleteProject).mockRejectedValue(
      new ResponseError(
        new Response(JSON.stringify({ code: 'project-changed' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    renderAt();
    await screen.findByRole('heading', { level: 1, name: 'q4' });

    const menu = await openMenu();
    await userEvent.click(
      within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: ButtonsI18nKeys.Delete,
    });
    await userEvent.click(
      within(dialog).getByRole('button', { name: ButtonsI18nKeys.Delete }),
    );

    /* The load, the re-read when the confirmation opens, and the reload after the conflict. */
    await waitFor(() => expect(getProject).toHaveBeenCalledTimes(3));
    expect(showNotificationMock).toHaveBeenCalled();
  });

  describe('live updates', () => {
    /** A watch stream the test feeds. */
    const createWatchStream = () => {
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const stream = new ReadableStream<Uint8Array>({
        start(streamController) {
          controller = streamController;
        },
      });
      return {
        stream,
        send: (event: object) =>
          controller.enqueue(
            new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`),
          ),
      };
    };

    const renderWatched = async () => {
      const watch = createWatchStream();
      vi.mocked(watchProjects).mockResolvedValue(watch.stream);
      const view = renderAt();
      await screen.findByRole('heading', { level: 1, name: 'q4' });
      /*
       * The chats' silent refresh skips while their first load is pending,
       * so an event sent before it settles would be dropped.
       */
      await screen.findByText('c1');
      await waitFor(() =>
        expect(watchProjects).toHaveBeenCalledWith(
          [PROJECT_ID],
          expect.objectContaining({ aborted: false }),
        ),
      );
      return { ...view, watch };
    };

    beforeEach(() => {
      vi.mocked(listProjectConversations).mockResolvedValue({
        items: [
          {
            id: `${PROJECT_ID}/conversations/c1`,
            name: 'c1',
            title: 'c1',
            isUnread: false,
          },
        ],
      });
    });

    it('refreshes the details and the chats without a spinner on an update', async () => {
      const { watch } = await renderWatched();
      vi.mocked(getProject).mockResolvedValue(
        details({ description: 'Edited elsewhere', etag: '"e2"' }),
      );
      vi.mocked(listProjectConversations).mockResolvedValue({
        items: [
          {
            id: `${PROJECT_ID}/conversations/c2`,
            name: 'c2',
            title: 'c2',
            isUnread: true,
          },
          {
            id: `${PROJECT_ID}/conversations/c1`,
            name: 'c1',
            title: 'c1',
            isUnread: false,
          },
        ],
      });

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });

      expect(await screen.findByText('Edited elsewhere')).toBeTruthy();
      expect(await screen.findByText('c2 (unread)')).toBeTruthy();
      expect(
        screen.getByRole('heading', { level: 1, name: 'q4' }),
      ).toBeTruthy();
    });

    it('shows a new output on an update without a reload', async () => {
      vi.mocked(listProjectArtifacts).mockResolvedValue({
        items: [{ name: 'report.pdf', updatedAt: 1 }],
      });
      const { watch } = await renderWatched();
      const region = await screen.findByRole('region', {
        name: ProjectsI18nKeys.OutputsTitle,
      });
      vi.mocked(getProject).mockResolvedValue(details({ etag: '"e2"' }));
      vi.mocked(listProjectArtifacts).mockResolvedValue({
        items: [
          { name: 'summary.md', updatedAt: 2 },
          { name: 'report.pdf', updatedAt: 1 },
        ],
      });

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });

      await waitFor(() =>
        expect(
          within(region).getAllByRole('button', {
            name: ProjectsI18nKeys.ViewOpenFile,
          }),
        ).toHaveLength(2),
      );
      expect(listProjectArtifacts).toHaveBeenCalledTimes(2);
      expect(
        screen.getByRole('heading', { level: 1, name: 'q4' }),
      ).toBeTruthy();
    });

    it('keeps the context search query through a refresh', async () => {
      const { watch } = await renderWatched();
      const search = screen.getByRole('textbox', {
        name: ProjectsI18nKeys.ViewProjectFilesSearch,
      });
      await userEvent.type(search, 'tick');
      vi.mocked(getProject).mockResolvedValue(details({ etag: '"e2"' }));

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });

      await waitFor(() => expect(getProject).toHaveBeenCalledTimes(2));
      expect(
        (
          screen.getByRole('textbox', {
            name: ProjectsI18nKeys.ViewProjectFilesSearch,
          }) as HTMLInputElement
        ).value,
      ).toBe('tick');
    });

    it('skips an update for the version already shown', async () => {
      const { watch } = await renderWatched();

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e1"',
      });
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(getProject).toHaveBeenCalledOnce();
    });

    it('announces a delete made elsewhere and returns to the projects list', async () => {
      const { watch, router } = await renderWatched();

      watch.send({ id: PROJECT_ID, action: 'DELETE', timestamp: 2 });

      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/projects'),
      );
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          message: ProjectsI18nKeys.ViewDeletedElsewhere,
        }),
      );
      expect(userConfig.replacePinnedProjectId).toHaveBeenCalledWith(
        PROJECT_ID,
        null,
      );
    });

    it('still leaves on a delete made elsewhere after its own delete failed', async () => {
      const { watch, router } = await renderWatched();
      vi.mocked(deleteProject).mockRejectedValue(
        new ResponseError(new Response(null, { status: 503 })),
      );
      const menu = await openMenu();
      await userEvent.click(
        within(menu).getByRole('menuitem', { name: ButtonsI18nKeys.Delete }),
      );
      const dialog = await screen.findByRole('dialog', {
        name: ButtonsI18nKeys.Delete,
      });
      await userEvent.click(
        within(dialog).getByRole('button', { name: ButtonsI18nKeys.Delete }),
      );
      await waitFor(() => expect(deleteProject).toHaveBeenCalled());

      watch.send({ id: PROJECT_ID, action: 'DELETE', timestamp: 2 });

      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/projects'),
      );
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          message: ProjectsI18nKeys.ViewDeletedElsewhere,
        }),
      );
    });

    it('leaves the page when a refresh finds the project gone', async () => {
      const { watch, router } = await renderWatched();
      vi.mocked(getProject).mockRejectedValue(
        new ResponseError(new Response(null, { status: 404 })),
      );

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });

      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/projects'),
      );
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          message: ProjectsI18nKeys.ViewDeletedElsewhere,
        }),
      );
    });

    it('announces lost access found by a refresh, unpins the project and returns to the list', async () => {
      const { watch, router } = await renderWatched();
      vi.mocked(getProject).mockRejectedValue(
        new ResponseError(new Response(null, { status: 403 })),
      );

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });

      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/projects'),
      );
      expect(showNotificationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          message: ProjectsI18nKeys.ViewAccessDenied,
        }),
      );
      expect(userConfig.replacePinnedProjectId).toHaveBeenCalledWith(
        PROJECT_ID,
        null,
      );
    });

    it('shows one toast when a delete event and lost access arrive together', async () => {
      const { watch, router } = await renderWatched();
      let rejectRefresh!: (reason: unknown) => void;
      vi.mocked(getProject).mockReturnValue(
        new Promise((_, reject) => {
          rejectRefresh = reject;
        }),
      );

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });
      await waitFor(() => expect(getProject).toHaveBeenCalledTimes(2));
      watch.send({ id: PROJECT_ID, action: 'DELETE', timestamp: 2 });
      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/projects'),
      );
      rejectRefresh(new ResponseError(new Response(null, { status: 403 })));
      await act(async () => undefined);

      expect(showNotificationMock).toHaveBeenCalledOnce();
    });

    it('keeps the page and shows no toast when a refresh fails for another reason', async () => {
      const { watch, router } = await renderWatched();
      vi.mocked(getProject).mockRejectedValue(
        new ResponseError(new Response(null, { status: 503 })),
      );

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });
      await waitFor(() => expect(getProject).toHaveBeenCalledTimes(2));
      await act(async () => undefined);

      expect(router.state.location.pathname).toBe(
        '/projects/view/a1b2c3/marketing/q4',
      );
      expect(showNotificationMock).not.toHaveBeenCalled();
      expect(
        screen.getByRole('heading', { level: 1, name: 'q4' }),
      ).toBeTruthy();
    });

    it('does not refresh on events while a chat is being created', async () => {
      const { watch } = await renderWatched();
      await userEvent.click(
        screen.getByRole('button', { name: 'start chat create' }),
      );
      vi.mocked(getProject).mockClear();
      vi.mocked(listProjectConversations).mockClear();
      vi.mocked(listProjectArtifacts).mockClear();

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });
      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 2,
        etag: '"e3"',
      });
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(getProject).not.toHaveBeenCalled();
      expect(listProjectConversations).not.toHaveBeenCalled();
      expect(listProjectArtifacts).not.toHaveBeenCalled();
    });

    it('runs one refresh when creating a chat failed after events were held back', async () => {
      const { watch } = await renderWatched();
      await userEvent.click(
        screen.getByRole('button', { name: 'start chat create' }),
      );
      vi.mocked(getProject).mockClear();
      vi.mocked(listProjectConversations).mockClear();
      vi.mocked(listProjectArtifacts).mockClear();
      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 1,
        etag: '"e2"',
      });
      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 2,
        etag: '"e3"',
      });
      await new Promise((resolve) => setTimeout(resolve, 20));

      await userEvent.click(
        screen.getByRole('button', { name: 'fail chat create' }),
      );

      await waitFor(() => expect(getProject).toHaveBeenCalledOnce());
      expect(listProjectConversations).toHaveBeenCalledOnce();
      expect(listProjectArtifacts).toHaveBeenCalledOnce();
    });

    it('sends no refresh when creating a chat failed and no event arrived', async () => {
      await renderWatched();
      await userEvent.click(
        screen.getByRole('button', { name: 'start chat create' }),
      );
      vi.mocked(getProject).mockClear();

      await userEvent.click(
        screen.getByRole('button', { name: 'fail chat create' }),
      );
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(getProject).not.toHaveBeenCalled();
    });

    it('refreshes on events again after a failed create was resumed', async () => {
      const { watch } = await renderWatched();
      await userEvent.click(
        screen.getByRole('button', { name: 'start chat create' }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'fail chat create' }),
      );
      vi.mocked(getProject).mockClear();

      watch.send({
        id: PROJECT_ID,
        action: 'UPDATE',
        timestamp: 3,
        etag: '"e4"',
      });

      await waitFor(() => expect(getProject).toHaveBeenCalledOnce());
    });

    it('refreshes on events again once the route names another project', async () => {
      const first = createWatchStream();
      const second = createWatchStream();
      vi.mocked(watchProjects)
        .mockResolvedValueOnce(first.stream)
        .mockResolvedValueOnce(second.stream);
      const { router } = renderAt();
      await screen.findByText('c1');
      await waitFor(() => expect(watchProjects).toHaveBeenCalledOnce());
      await userEvent.click(
        screen.getByRole('button', { name: 'start chat create' }),
      );

      const otherId = 'projects/a1b2c3/marketing/q5';
      vi.mocked(getProject).mockResolvedValue(
        details({ id: otherId, name: 'q5', path: 'marketing/q5' }),
      );
      await router.navigate('/projects/view/a1b2c3/marketing/q5');
      await screen.findByRole('heading', { level: 1, name: 'q5' });
      await waitFor(() => expect(watchProjects).toHaveBeenCalledTimes(2));
      vi.mocked(getProject).mockClear();

      second.send({
        id: otherId,
        action: 'UPDATE',
        timestamp: 5,
        etag: '"e9"',
      });

      await waitFor(() => expect(getProject).toHaveBeenCalledOnce());
    });

    it('closes the watch when the user leaves the page', async () => {
      const { router } = await renderWatched();
      const signal = vi.mocked(watchProjects).mock.calls[0][1] as AbortSignal;

      await router.navigate('/projects');

      await waitFor(() => expect(signal.aborted).toBe(true));
    });
  });
});
