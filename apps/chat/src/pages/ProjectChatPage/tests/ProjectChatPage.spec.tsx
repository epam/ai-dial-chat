import { ProjectSource, ResponseError } from '@epam/ai-dial-chat-api-client';
import { useIsMobile } from '@epam/ai-dial-chat-shared';
import { SKELETON_MIN_DURATION_MS } from '@epam/ai-dial-ui-kit';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advanceSkeletonTime,
  getStatusRegions,
  queryBusyRegion,
} from '../../../../../../tools/testing/skeleton.mjs';
import {
  NotFoundI18nKeys,
  ProjectsI18nKeys,
} from '../../../constants/translation-keys';
import { ChatLayoutHeaderSlotContext } from '../../../context/ChatLayoutHeaderSlotContext';
import { useConversationDataSource } from '../../../context/ConversationDataSourceContext';
import {
  useAppConfig as useAppConfigMock,
  useFeatureFlag as useFeatureFlagMock,
} from '../../../context/tests/app-config-context-mock';
import { getProject } from '../../../server-api/projects.api';
import ProjectChatPage from '../ProjectChatPage';

vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
vi.mock('../../../server-api/projects.api', () => ({ getProject: vi.fn() }));
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: vi.fn(() => false),
}));
vi.mock('../../../context/ConversationsContext', () => ({
  useConversations: () => ({}),
}));
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { bucket: 'a1b2c3' } }),
}));
/* Every `ConversationPage` instance the page mounts, so a remount is observable. */
const conversationPageMounts = vi.hoisted(() => ({ count: 0 }));

/* The page under test hosts the conversation; the conversation page itself is covered elsewhere. */
vi.mock('../../Conversation/Conversation', () => ({
  ConversationPage: ({
    conversationId,
    isHostLoading,
  }: {
    conversationId?: string;
    isHostLoading?: boolean;
  }) => {
    const source = useConversationDataSource();
    useState(() => {
      conversationPageMounts.count += 1;
      return null;
    });
    if (isHostLoading) return <p>waiting for the project</p>;
    return (
      <p>
        {`conversation ${conversationId} read-only:${String(source.isReadOnly(conversationId ?? ''))} duplicate:${String(source.canDuplicate)} exit:${source.getExitRoute()}`}
      </p>
    );
  },
}));

/* The owner manages; a share recipient never does, with or without edit access. */
const project = (canEdit: boolean, bucket = 'a1b2c3', canManage = canEdit) => ({
  id: `projects/${bucket}/q4`,
  name: 'Q4 launch',
  bucket,
  path: 'q4',
  source: canManage ? ProjectSource.Personal : ProjectSource.Shared,
  description: '',
  instructions: '',
  contextFiles: [],
  etag: '"e1"',
  contentVersion: '"cv1"',
  conversationCount: 1,
  canEdit,
  canManage,
});

/* Stands in for `ChatLayout`: a top bar whose start cell is offered to the page. */
const LayoutWithHeaderSlot = () => {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <>
      <header aria-label="layout bar" ref={setSlot} />
      <ChatLayoutHeaderSlotContext.Provider value={slot}>
        <ProjectChatPage />
      </ChatLayoutHeaderSlotContext.Provider>
    </>
  );
};

const renderAt = (
  path = '/projects/chat/a1b2c3/q4/.conversations/x',
  state?: unknown,
  { inLayout = false }: { inLayout?: boolean } = {},
) => {
  const router = createMemoryRouter(
    [
      {
        path: '/projects/chat/:bucket/*',
        element: inLayout ? <LayoutWithHeaderSlot /> : <ProjectChatPage />,
      },
      { path: '/projects/view/:bucket/*', element: <p>project view</p> },
      { path: '/projects', element: <p>projects list</p> },
    ],
    { initialEntries: [{ pathname: path, state }] },
  );
  render(<RouterProvider router={router} />);
  return { router };
};

/* A `getProject` the test settles by hand. */
const deferProject = () => {
  const handlers: {
    resolve: (value: ReturnType<typeof project>) => void;
    reject: (reason: unknown) => void;
  } = { resolve: () => undefined, reject: () => undefined };
  vi.mocked(getProject).mockReturnValue(
    new Promise((resolve, reject) => {
      handlers.resolve = resolve;
      handlers.reject = reject;
    }),
  );
  return handlers;
};

/* No status region of the page carries text: the conversation page owns the loading announcement. */
const expectNothingAnnounced = () =>
  expect(
    getStatusRegions().filter((region) => region.textContent !== ''),
  ).toEqual([]);

describe('ProjectChatPage', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    conversationPageMounts.count = 0;
    vi.mocked(useIsMobile).mockReturnValue(false);
    document.documentElement.dir = 'ltr';
    useAppConfigMock.mockReturnValue({ status: 'ready', config: {} });
    useFeatureFlagMock.mockReturnValue(true);
    vi.mocked(getProject).mockResolvedValue(project(true));
  });

  it('renders the not-found page when projects are disabled', () => {
    useFeatureFlagMock.mockReturnValue(false);

    renderAt();

    expect(screen.getByText(NotFoundI18nKeys.Title)).toBeTruthy();
    expect(getProject).not.toHaveBeenCalled();
  });

  it('renders the project not-found state for a route without a conversation', async () => {
    renderAt('/projects/chat/a1b2c3/q4');

    expect(
      screen.getByRole('heading', { name: ProjectsI18nKeys.ViewNotFound }),
    ).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: ProjectsI18nKeys.ViewBrowseProjects }),
    );
    expect(await screen.findByText('projects list')).toBeTruthy();
  });

  it('hosts the conversation with the project data source', async () => {
    renderAt();

    expect(
      await screen.findByText(
        'conversation projects/a1b2c3/q4/.conversations/x read-only:false duplicate:false exit:/projects/view/a1b2c3/q4',
      ),
    ).toBeTruthy();
    expect(getProject).toHaveBeenCalledWith(
      'projects/a1b2c3/q4',
      expect.anything(),
    );
  });

  it('hosts the conversation from the opening page project before the details load', () => {
    vi.mocked(getProject).mockReturnValue(new Promise(() => undefined));

    renderAt(undefined, {
      project: { id: 'projects/a1b2c3/q4', name: 'Q4 launch', canEdit: true },
    });

    expect(
      screen.getByText(
        'conversation projects/a1b2c3/q4/.conversations/x read-only:false duplicate:false exit:/projects/view/a1b2c3/q4',
      ),
    ).toBeTruthy();
  });

  it('replaces the chat with the lost-access state even when the opening page passed the project', async () => {
    vi.mocked(getProject).mockRejectedValue(
      new ResponseError(new Response(null, { status: 403 })),
    );
    const { router } = renderAt(undefined, {
      project: { id: 'projects/a1b2c3/q4', name: 'Q4 launch', canEdit: true },
    });

    expect(
      await screen.findByRole('heading', {
        name: ProjectsI18nKeys.ViewAccessDenied,
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(ProjectsI18nKeys.ViewAccessDeniedDescription, {
        selector: ':not([role="status"])',
      }),
    ).toBeTruthy();
    expect(getStatusRegions().map((region) => region.textContent)).toContain(
      `${ProjectsI18nKeys.ViewAccessDenied}. ${ProjectsI18nKeys.ViewAccessDeniedDescription}`,
    );
    expect(screen.queryByText(/^conversation /)).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: ProjectsI18nKeys.ViewBrowseProjects }),
    );
    expect(router.state.location.pathname).toBe('/projects');
  });

  it('keeps the chat open when the details fail for another reason', async () => {
    vi.mocked(getProject).mockRejectedValue(
      new ResponseError(new Response(null, { status: 503 })),
    );
    renderAt(undefined, {
      project: { id: 'projects/a1b2c3/q4', name: 'Q4 launch', canEdit: true },
    });

    await waitFor(() => expect(getProject).toHaveBeenCalled());
    expect(screen.getByText(/^conversation /)).toBeTruthy();
    expect(
      screen.queryByRole('heading', {
        name: ProjectsI18nKeys.ViewAccessDenied,
      }),
    ).toBeNull();
  });

  it('ignores a navigation project of another project', () => {
    vi.mocked(getProject).mockReturnValue(new Promise(() => undefined));

    renderAt(undefined, {
      project: { id: 'projects/a1b2c3/other', name: 'Other', canEdit: true },
    });

    expect(screen.getByText('waiting for the project')).toBeTruthy();
    expect(screen.queryByText(/^conversation /)).toBeNull();
  });

  it('leaves the loading state to the conversation page while the project loads, and keeps that page when it arrives', async () => {
    const pending = deferProject();

    renderAt();

    expect(screen.getByText('waiting for the project')).toBeTruthy();
    expectNothingAnnounced();
    expect(screen.queryByRole('link', { name: 'Q4 launch' })).toBeNull();

    pending.resolve(project(true));

    expect(
      await screen.findByText(
        'conversation projects/a1b2c3/q4/.conversations/x read-only:false duplicate:false exit:/projects/view/a1b2c3/q4',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Q4 launch' })).toBeTruthy();
    expect(conversationPageMounts.count).toBe(1);
  });

  it('announces the not-found state that replaces a drawn loading skeleton, through a region mounted before it', async () => {
    vi.useFakeTimers();
    const pending = deferProject();
    renderAt();
    advancePastSkeletonDelay();
    expect(screen.getByText('waiting for the project')).toBeTruthy();
    const regionsBefore = getStatusRegions();

    await act(async () => {
      pending.reject(new ResponseError(new Response(null, { status: 404 })));
    });

    const announcing = getStatusRegions().find(
      (region) => region.textContent === ProjectsI18nKeys.ViewNotFound,
    );
    expect(announcing).toBeTruthy();
    expect(regionsBefore).toContain(announcing);
    /* The action stays outside the region, so it is not read as part of the message. */
    expect(within(announcing as HTMLElement).queryByRole('button')).toBeNull();
    expect(
      screen.getByRole('button', { name: ProjectsI18nKeys.ViewBrowseProjects }),
    ).toBeTruthy();
    expect(screen.queryByText('waiting for the project')).toBeNull();
  });

  it('holds the breadcrumb bar on mobile while the project loads, so the conversation below does not move', async () => {
    vi.useFakeTimers();
    vi.mocked(useIsMobile).mockReturnValue(true);
    const pending = deferProject();
    renderAt(undefined, undefined, { inLayout: true });

    const placeholder = queryBusyRegion();
    expect(placeholder).toBeTruthy();
    expect(
      placeholder?.compareDocumentPosition(
        screen.getByText('waiting for the project'),
      ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      within(screen.getByRole('banner', { name: 'layout bar' })).queryByRole(
        'link',
      ),
    ).toBeNull();

    advancePastSkeletonDelay();
    expect(queryBusyRegion()).toBe(placeholder);
    expectNothingAnnounced();

    await act(async () => {
      pending.resolve(project(true));
    });
    advanceSkeletonTime(SKELETON_MIN_DURATION_MS - 1);
    expect(queryBusyRegion()).toBe(placeholder);
    expect(screen.queryByRole('link', { name: 'Q4 launch' })).toBeNull();

    advanceSkeletonTime(1);
    expect(queryBusyRegion()).toBeNull();
    expect(screen.getByRole('link', { name: 'Q4 launch' })).toBeTruthy();
  });

  it('holds no breadcrumb placeholder when the breadcrumb takes the layout top bar', () => {
    deferProject();

    renderAt(undefined, undefined, { inLayout: true });

    expect(screen.getByText('waiting for the project')).toBeTruthy();
    expect(queryBusyRegion()).toBeNull();
  });

  it('renders the breadcrumb in the layout top bar on desktop', async () => {
    renderAt(undefined, undefined, { inLayout: true });

    const bar = screen.getByRole('banner', { name: 'layout bar' });
    expect(
      await within(bar).findByRole('link', { name: 'Q4 launch' }),
    ).toBeTruthy();
  });

  it('keeps the breadcrumb on the page on mobile', async () => {
    vi.mocked(useIsMobile).mockReturnValue(true);

    renderAt(undefined, undefined, { inLayout: true });

    expect(await screen.findByRole('link', { name: 'Q4 launch' })).toBeTruthy();
    expect(
      within(screen.getByRole('banner', { name: 'layout bar' })).queryByRole(
        'link',
      ),
    ).toBeNull();
  });

  it('opens a shared project conversation read-only', async () => {
    vi.mocked(getProject).mockResolvedValue(project(false, 'z9y8x7'));

    renderAt('/projects/chat/z9y8x7/q4/.conversations/x');

    expect(
      await screen.findByText(/read-only:true duplicate:false/),
    ).toBeTruthy();
  });

  it('opens a shared project conversation writable for an editor', async () => {
    vi.mocked(getProject).mockResolvedValue(project(true, 'z9y8x7', false));

    renderAt('/projects/chat/z9y8x7/q4/.conversations/x');

    expect(
      await screen.findByText(/read-only:false duplicate:false/),
    ).toBeTruthy();
  });

  it('goes back to the project from the breadcrumb', async () => {
    const { router } = renderAt();

    await userEvent.click(
      await screen.findByRole('button', {
        name: ProjectsI18nKeys.ChatBackToProject,
      }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/projects/view/a1b2c3/q4'),
    );
  });

  it('mirrors the back arrow and keeps logical layout in RTL', async () => {
    document.documentElement.dir = 'rtl';

    renderAt();

    const back = await screen.findByRole('button', {
      name: ProjectsI18nKeys.ChatBackToProject,
    });
    // eslint-disable-next-line testing-library/no-node-access -- the RTL mirror is a CSS class on the decorative icon, which no query reaches
    expect(back.querySelector('svg')?.getAttribute('class')).toContain(
      'rtl:scale-x-[-1]',
    );
    expect(screen.getByRole('link').getAttribute('href')).toBe(
      '/projects/view/a1b2c3/q4',
    );
  });
});
