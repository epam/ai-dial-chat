import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createContext,
  useContext,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageKey } from '../../types/storage-key';
import App from '../app';

const BUMP_LABEL = 'bump sidebar value';

/*
 * Stands in for SourcesSidebarContext: the real one carries the displayed
 * conversation's messages, so every stream chunk hands App a new value.
 */
const SidebarValueContext = createContext<{ revision: number }>({
  revision: 0,
});

/*
 * Stands in for AttachmentCanvasContext and the overlay feature state: App is
 * memoized with no props, so a test changes `mocks.canvas` or
 * `mocks.enabledFeatures` and provides a new revision to re-render it, as a
 * context update would.
 */
const CanvasRevisionContext = createContext(0);

const mocks = vi.hoisted(() => ({
  panelCommits: 0,
  activeConversationId: undefined as string | undefined,
  closeSourcesPanel: () => undefined,
  closePanel: vi.fn(),
  togglePanel: () => undefined,
  canvas: {
    content: { type: 'plain-text', text: '' },
    closeCanvas: () => undefined,
    isOpen: false,
    isFullWidth: false,
  },
  enabledFeatures: new Set<string>(),
  canvasProps: null as {
    minWidth?: number;
    defaultWidth?: number;
    leftActions?: ReactNode;
    isMobile?: boolean;
    isBoundedOverlay?: boolean;
    isFullWidthToggleEnabled?: boolean;
  } | null,
  isMobile: false,
  isTablet: false,
  isSourcesOpen: false,
  isAfterLoadIdle: false,
}));

vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-attachment-canvas')>()),
  AttachmentCanvasContainer: (props: {
    minWidth?: number;
    defaultWidth?: number;
    leftActions?: ReactNode;
    isMobile?: boolean;
    isBoundedOverlay?: boolean;
    isFullWidthToggleEnabled?: boolean;
  }) => {
    mocks.canvasProps = props;
    return <aside aria-label="attachment canvas" />;
  },
  useAttachmentCanvas: () => {
    useContext(CanvasRevisionContext);
    return mocks.canvas;
  },
}));
vi.mock('../../hooks/attachment/useMcpAppHostAdapter', () => ({
  useMcpAppHostAdapter: () => ({ hostContext: undefined }),
}));
vi.mock('@epam/ai-dial-chat-hooks/file-manager-canvas', () => ({
  clearAttachmentCache: vi.fn(),
}));
vi.mock('@epam/ai-dial-chat-hooks/viewport-layout', async (original) => ({
  ...(await original<
    typeof import('@epam/ai-dial-chat-hooks/viewport-layout')
  >()),
  usePanelMaxWidth: () => 1200,
  useViewportWidth: () => 1440,
}));
vi.mock('../../context/SourcesSidebarContext', () => ({
  useSourcesSidebar: () => {
    useContext(SidebarValueContext);
    return {
      handleClose: mocks.closeSourcesPanel,
      isOpen: mocks.isSourcesOpen,
    };
  },
}));
vi.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ currentTheme: 'dark', colorScheme: 'dark' }),
}));
vi.mock('../../context/ActiveScheduledTaskContext', () => ({
  ActiveScheduledTaskProvider: ({ children }: { children: unknown }) =>
    children,
}));
vi.mock('../../hooks/attachment/useCanvasVisualizerMessageHandler', () => ({
  useCanvasVisualizerMessageHandler: () => undefined,
}));
vi.mock('../../hooks/attachment/usePdfPreviewLoader', () => ({
  usePdfPreviewLoader: () => undefined,
}));
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: () => mocks.isMobile,
  useIsTablet: () => mocks.isTablet,
}));
vi.mock('../../hooks/conversation/useConversationListBridge', () => ({
  useConversationListBridge: () => undefined,
}));
vi.mock(
  '../../hooks/conversation-panel/useConversationPanelRouteState',
  () => ({
    useConversationPanelRouteState: () => ({
      isPanelOpen: true,
      closePanel: mocks.closePanel,
      togglePanel: mocks.togglePanel,
    }),
  }),
);
vi.mock('../../hooks/overlay/useOverlayPendingModel', () => ({
  useOverlayPendingModel: () => undefined,
}));
vi.mock('@epam/ai-dial-chat-hooks/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-hooks/utils')>()),
  useAppVersionCheck: () => ({ isNewVersionAvailable: false }),
}));
vi.mock('../../hooks/useUiFeature', () => ({
  useUiFeature: (feature: string) => {
    useContext(CanvasRevisionContext);
    return mocks.enabledFeatures.has(feature);
  },
}));
vi.mock('../../utils/pdf', () => ({ configurePdfWorker: vi.fn() }));

vi.mock(
  '../../components/ConversationPanel/ConversationPanelView',
  async () => {
    const { memo } = await import('react');
    return {
      default: memo(
        ({ activeConversationId }: { activeConversationId?: string }) => {
          mocks.panelCommits += 1;
          mocks.activeConversationId = activeConversationId;
          return null;
        },
      ),
    };
  },
);
vi.mock('../../components/AnnouncementBanner/AnnouncementBanner', () => ({
  default: () => null,
}));
vi.mock('../../hooks/useIsAfterLoadIdle', () => ({
  useIsAfterLoadIdle: () => mocks.isAfterLoadIdle,
}));
vi.mock('../../components/OnboardingHints/OnboardingHints', () => ({
  default: () => <p>onboarding tour</p>,
}));
vi.mock('../../components/ChatLayout/ChatLayout', () => ({
  default: () => null,
}));
vi.mock(
  '../../components/ConversationSourcesPanel/ConversationSourcesPanel',
  () => ({ default: () => <aside aria-label="sources panel" /> }),
);
vi.mock('../../components/Header/Header', () => ({ default: () => null }));
vi.mock('../../components/Header/SourcesSidebarToggle', () => ({
  default: () => <button>sources toggle</button>,
}));
vi.mock('../../components/Navigation/SidebarNavigation', () => ({
  default: ({ chats }: { chats?: ReactNode }) => <nav>{chats}</nav>,
}));
vi.mock('../../components/NewVersionFallback/NewVersionFallback', () => ({
  default: () => null,
}));
vi.mock('../../components/SigninInterruptGate/SigninInterruptGate', () => ({
  default: () => null,
}));
vi.mock('../../pages/ConversationRoute/ConversationRoute', () => ({
  default: () => null,
}));
vi.mock('../../pages/Conversation/Conversation', () => ({
  ConversationPage: () => null,
}));
vi.mock('../../pages/DialFileManagerPage/DialFileManagerPage', () => ({
  default: () => null,
}));
vi.mock('../../components/CatalogView/CatalogView', () => ({
  default: () => null,
}));
vi.mock('../../pages/ProjectsPage/ProjectsPage', () => ({
  default: () => <p>Projects list page</p>,
}));
vi.mock('../../pages/ProjectCreatePage/ProjectCreatePage', () => ({
  default: () => <p>New project page</p>,
}));
vi.mock('../../pages/ProjectEditPage/ProjectEditPage', () => ({
  default: () => <p>Edit project page</p>,
}));
vi.mock('../../pages/ProjectViewPage/ProjectViewPage', () => ({
  default: () => <p>View project page</p>,
}));

const SidebarValueHost: FC = () => {
  const [value, setValue] = useState({ revision: 0 });
  return (
    <SidebarValueContext.Provider value={value}>
      <button
        onClick={() => setValue((prev) => ({ revision: prev.revision + 1 }))}
      >
        {BUMP_LABEL}
      </button>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </SidebarValueContext.Provider>
  );
};

describe('app', () => {
  beforeEach(() => {
    mocks.panelCommits = 0;
    mocks.enabledFeatures = new Set();
    mocks.canvasProps = null;
    mocks.isMobile = false;
    mocks.isTablet = false;
    mocks.isSourcesOpen = false;
    mocks.isAfterLoadIdle = false;
    mocks.canvas.isOpen = false;
    mocks.canvas.isFullWidth = false;
  });

  describe('App — conversation panel memo boundary', () => {
    it('does not re-render the conversation panel when an unrelated context value changes', async () => {
      render(<SidebarValueHost />);
      const commitsAfterMount = mocks.panelCommits;

      await userEvent.click(screen.getByRole('button', { name: BUMP_LABEL }));

      expect(mocks.panelCommits).toBe(commitsAfterMount);
    });
  });

  describe('App — active conversation id', () => {
    it.each([
      ['bkt/gpt-4o__50%2525%20done%252FQ1__r1'],
      ['bkt/gpt-4o__My%20chat__r2'],
    ])(
      'passes the panel the encoded route id %s, the form of its list ids',
      async (id) => {
        render(
          <MemoryRouter initialEntries={[`/conversations/${id}`]}>
            <App />
          </MemoryRouter>,
        );
        await screen.findByRole('main');

        expect(mocks.activeConversationId).toBe(id);
      },
    );
  });

  describe('App — attachment canvas container mounting', () => {
    /* These cover where the canvas may appear once the page has loaded. */
    beforeEach(() => {
      mocks.isAfterLoadIdle = true;
    });

    const renderAt = async (
      path: string,
      features: OverlayFeature[] = [],
    ): Promise<void> => {
      mocks.enabledFeatures = new Set(features);
      render(
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>,
      );
      await screen.findByRole('main');
    };

    const queryCanvas = () => screen.queryByLabelText('attachment canvas');

    // The canvas container is lazy, so a route that shows it mounts it a tick after `main`.
    const renderWithCanvas = async (
      path: string,
      features: OverlayFeature[] = [],
    ): Promise<void> => {
      await renderAt(path, features);
      await screen.findByLabelText('attachment canvas', {}, { timeout: 10000 });
    };

    it('renders the canvas on the file manager page with AttachmentsManager disabled', async () => {
      await renderWithCanvas('/files', [OverlayFeature.FileManager]);

      expect(queryCanvas()).toBeTruthy();
    });

    it('gives the file manager page a 400 px minimum width', async () => {
      await renderWithCanvas('/files', [OverlayFeature.FileManager]);

      expect(mocks.canvasProps?.minWidth).toBe(400);
    });

    it('renders the canvas on a conversation route when AttachmentsManager is enabled', async () => {
      await renderWithCanvas('/', [OverlayFeature.AttachmentsManager]);

      expect(queryCanvas()).toBeTruthy();
    });

    it('gives a conversation route the 600 px conversation minimum', async () => {
      await renderWithCanvas('/', [OverlayFeature.AttachmentsManager]);

      expect(mocks.canvasProps?.minWidth).toBe(600);
    });

    it('does not render the canvas on a conversation route when AttachmentsManager is disabled', async () => {
      await renderAt('/');

      expect(queryCanvas()).toBeNull();
    });

    it('does not render the canvas on other routes', async () => {
      await renderAt('/catalog', [OverlayFeature.AttachmentsManager]);

      expect(queryCanvas()).toBeNull();
    });

    it.each([
      ['New project', '/projects/new'],
      ['project edit', '/projects/edit/bucket-1/projects/support'],
      ['project view', '/projects/view/bucket-1/projects/support'],
    ])(
      'renders the canvas on the %s page without the AttachmentsManager feature',
      async (_, path) => {
        await renderWithCanvas(path);

        expect(queryCanvas()).toBeTruthy();
      },
    );

    it('does not render the canvas on the projects list', async () => {
      await renderAt('/projects');

      expect(queryCanvas()).toBeNull();
    });

    it('keeps the conversation default width on a project page', async () => {
      await renderWithCanvas('/projects/new');

      expect(mocks.canvasProps?.minWidth).toBe(600);
    });

    it('opts project previews into a bounded overlay without changing the mobile layout signal', async () => {
      mocks.isMobile = true;
      mocks.isTablet = true;
      await renderWithCanvas('/projects/new');
      expect(mocks.canvasProps?.isBoundedOverlay).toBe(true);
      expect(mocks.canvasProps?.isMobile).toBe(true);
      expect(mocks.closePanel).not.toHaveBeenCalled();
    });

    it('renders the canvas in its mobile full-screen mode on a mobile project page', async () => {
      mocks.isMobile = true;
      await renderWithCanvas('/projects/new');

      expect(queryCanvas()).toBeTruthy();
      expect(mocks.canvasProps?.isMobile).toBe(true);
    });

    it('offers no sources toggle in the canvas header on a mobile project page', async () => {
      mocks.isMobile = true;
      await renderWithCanvas('/projects/view/bucket-1/projects/support');

      expect(mocks.canvasProps?.leftActions).toBeUndefined();
    });

    it('keeps the sources toggle in the canvas header on a mobile conversation route', async () => {
      mocks.isMobile = true;
      await renderWithCanvas('/', [OverlayFeature.AttachmentsManager]);

      expect(mocks.canvasProps?.leftActions).toBeTruthy();
    });
  });

  describe('App — canvas replacing the sources panel', () => {
    beforeEach(() => {
      mocks.isAfterLoadIdle = true;
      mocks.enabledFeatures = new Set([OverlayFeature.AttachmentsManager]);
      localStorage.setItem(StorageKey.ConversationSourcesWidth, '814');
    });

    afterEach(() => {
      localStorage.clear();
    });

    const conversationPage = (revision: number) => (
      <CanvasRevisionContext.Provider value={revision}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </CanvasRevisionContext.Provider>
    );

    const openCanvas = async (isSourcesOpen: boolean) => {
      mocks.isSourcesOpen = isSourcesOpen;
      const { rerender } = render(conversationPage(0));
      await screen.findByLabelText('attachment canvas');
      mocks.canvas.isOpen = true;
      mocks.isSourcesOpen = false;
      rerender(conversationPage(1));
    };

    it('opens the canvas at the width the user gave the sources panel', async () => {
      await openCanvas(true);

      expect(mocks.canvasProps?.defaultWidth).toBe(814);
    });

    it('opens the canvas at the conversation default when the user never resized the panel', async () => {
      localStorage.removeItem(StorageKey.ConversationSourcesWidth);
      await openCanvas(true);

      expect(mocks.canvasProps?.defaultWidth).toBe(800);
    });

    it('opens the canvas at the conversation default with the panel closed', async () => {
      await openCanvas(false);

      expect(mocks.canvasProps?.defaultWidth).toBe(800);
    });
  });

  describe('App — full-width canvas', () => {
    beforeEach(() => {
      mocks.isAfterLoadIdle = true;
      mocks.enabledFeatures = new Set([OverlayFeature.AttachmentsManager]);
      mocks.canvas.isOpen = true;
    });

    const conversationPage = (revision: number) => (
      <CanvasRevisionContext.Provider value={revision}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </CanvasRevisionContext.Provider>
    );

    /*
     * Renders a conversation with the canvas open; `update` applies a canvas
     * or feature state change (Expand, Exit, Close) and re-renders the same
     * tree, as the context update would.
     */
    const renderConversation = async () => {
      let revision = 0;
      const { rerender } = render(conversationPage(revision));
      await screen.findByLabelText('attachment canvas');
      const update = (change: () => void) => {
        change();
        revision += 1;
        rerender(conversationPage(revision));
      };
      return { update };
    };

    it('offers the full-width toggle to the canvas', async () => {
      await renderConversation();

      expect(mocks.canvasProps?.isFullWidthToggleEnabled).toBe(true);
    });

    it('keeps the page shown while the canvas is beside it', async () => {
      await renderConversation();

      expect(screen.getByRole('main')).toBeTruthy();
    });

    it('hides the page on Expand and shows the same page again on Exit', async () => {
      const { update } = await renderConversation();
      const page = screen.getByRole('main');

      update(() => {
        mocks.canvas.isFullWidth = true;
      });

      expect(screen.queryByRole('main')).toBeNull();
      /* Hidden, not unmounted, so the page keeps its state. */
      expect(screen.getByRole('main', { hidden: true })).toBe(page);

      update(() => {
        mocks.canvas.isFullWidth = false;
      });

      expect(screen.getByRole('main')).toBe(page);
    });

    it('shows the same page again when the full-width canvas closes', async () => {
      const { update } = await renderConversation();
      const page = screen.getByRole('main');
      update(() => {
        mocks.canvas.isFullWidth = true;
      });

      update(() => {
        mocks.canvas.isOpen = false;
      });

      expect(screen.getByRole('main')).toBe(page);
    });

    it('shows the page when the host turns the attachments manager off in full width', async () => {
      const { update } = await renderConversation();
      update(() => {
        mocks.canvas.isFullWidth = true;
      });

      update(() => {
        mocks.enabledFeatures = new Set();
      });

      expect(screen.queryByLabelText('attachment canvas')).toBeNull();
      expect(screen.getByRole('main')).toBeTruthy();
    });

    it('keeps the page shown on mobile even when full width was set on desktop', async () => {
      mocks.isMobile = true;
      mocks.canvas.isFullWidth = true;
      await renderConversation();

      expect(screen.getByRole('main')).toBeTruthy();
    });
  });

  describe('App — closed overlays while the page loads', () => {
    const renderAt = async (
      path: string,
      features: OverlayFeature[] = [],
    ): Promise<void> => {
      mocks.enabledFeatures = new Set(features);
      render(
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>,
      );
      await screen.findByRole('main');
    };

    it('mounts no closed canvas, sources panel or onboarding tour before the page has loaded', async () => {
      await renderAt('/', [OverlayFeature.AttachmentsManager]);

      expect(screen.queryByLabelText('attachment canvas')).toBeNull();
      expect(screen.queryByLabelText('sources panel')).toBeNull();
      expect(screen.queryByText('onboarding tour')).toBeNull();
    });

    it('mounts the canvas as soon as it opens, even before the page has loaded', async () => {
      mocks.canvas.isOpen = true;
      await renderAt('/files', [OverlayFeature.FileManager]);

      expect(await screen.findByLabelText('attachment canvas')).toBeTruthy();
    });

    it('mounts the sources panel as soon as it opens, even before the page has loaded', async () => {
      mocks.isSourcesOpen = true;
      await renderAt('/');

      expect(await screen.findByLabelText('sources panel')).toBeTruthy();
    });

    it('mounts the closed overlays and the onboarding tour once the page has loaded', async () => {
      mocks.isAfterLoadIdle = true;
      await renderAt('/', [OverlayFeature.AttachmentsManager]);

      expect(await screen.findByLabelText('attachment canvas')).toBeTruthy();
      expect(await screen.findByLabelText('sources panel')).toBeTruthy();
      expect(await screen.findByText('onboarding tour')).toBeTruthy();
    });
  });

  describe('App — projects routes', () => {
    it('renders the New project page on /projects/new', async () => {
      render(
        <MemoryRouter initialEntries={['/projects/new']}>
          <App />
        </MemoryRouter>,
      );

      expect(await screen.findByText('New project page')).toBeTruthy();
      expect(screen.queryByText('Projects list page')).toBeNull();
    });

    it('keeps the list page on /projects', async () => {
      render(
        <MemoryRouter initialEntries={['/projects']}>
          <App />
        </MemoryRouter>,
      );

      expect(await screen.findByText('Projects list page')).toBeTruthy();
    });
  });
});
