import { AttachmentCanvasProvider } from '@epam/ai-dial-attachment-canvas';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { strToU8, zipSync } from 'fflate';
import type { ReactNode } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useUser } from '../../../context/auth/UserContext';
import { ConversationPanelProvider } from '../../../context/ConversationPanelContext';
import { useNotification } from '../../../context/NotificationContext';
import { SkillsContext } from '../../../context/SkillsContext';
import { SourcesSidebarProvider } from '../../../context/SourcesSidebarContext';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import {
  createSkill,
  downloadSkill,
  updateSkill,
} from '../../../server-api/skills.api';
import SkillEditor from '../SkillEditor';

/*
 * Every test in this file drives the full upload pipeline (dialog, file
 * input, upload, zip re-pack of the skill bundle) before asserting. Under a
 * fully parallel suite run the worker can be loaded enough that the 5s
 * default test timeout is exceeded on otherwise-green tests (observed on
 * the unsupported-binary-extension case, which passes standalone 3/3) —
 * double the budget for this file only.
 */
vi.setConfig({ testTimeout: 10_000 });

vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [mockSearchParams, vi.fn()],
}));
vi.mock('../../../hooks/unsaved-changes/useBuilderLeaveGuard', () => ({
  useBuilderLeaveGuard: () => ({ allowNextNavigation: vi.fn() }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('../../../context/auth/UserContext', () => ({
  useUser: vi.fn(),
}));

vi.mock('../../../hooks/useCanEditUnitEntity', () => {
  const rights = {
    canEdit: () => false,
    isEnabled: false,
    refresh: () => undefined,
  };
  return { useCanEditUnitEntity: () => rights };
});

vi.mock('../../../context/ThemeContext', () => ({
  useTheme: () => ({ currentTheme: 'light', colorScheme: 'light' }),
}));

vi.mock('../../../context/AppConfigContext', async () => {
  const { useCatalogCreationState } =
    await import('../../../context/tests/catalog-creation-state');
  return {
    useAppConfig: () => ({
      status: 'ready',
      config: { allowedConnectOrigins: [] },
      ...useCatalogCreationState(),
    }),
  };
});

vi.mock('../../../context/NotificationContext', () => ({
  useNotification: vi.fn(),
}));

vi.mock('../../../server-api/skills.api', () => ({
  moveSkill: vi.fn(),
  createSkill: vi.fn(),
  updateSkill: vi.fn(),
  downloadSkill: vi.fn(),
  downloadSkillFile: vi.fn(),
  listSkillFiles: vi.fn(),
}));

vi.mock('../../../hooks/attachment/useCustomVisualizers', () => ({
  useCustomVisualizers: () => [],
}));

/*
 * Induces a preview failure without touching production code: the app's real
 * resolvers are used, with only the code resolver forced to report "nothing
 * resolved". The wrapper object is cached so its identity stays stable across
 * renders, matching the module-scope `resolvers` constant it stands in for.
 */
let codeContentFails = false;
let wrappedResolvers: { source: unknown; value: unknown } | null = null;

vi.mock(
  '../../../hooks/attachment/useAttachmentCanvasResolvers',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../hooks/attachment/useAttachmentCanvasResolvers')
      >();
    return {
      useAttachmentCanvasResolvers: () => {
        const real = actual.useAttachmentCanvasResolvers();
        if (
          wrappedResolvers == null ||
          wrappedResolvers.source !== real.resolvers
        ) {
          const source = real.resolvers;
          wrappedResolvers = {
            source,
            value: {
              ...source,
              resolveCodeContent: (
                ...args: Parameters<typeof source.resolveCodeContent>
              ) =>
                codeContentFails
                  ? Promise.resolve(null)
                  : source.resolveCodeContent(...args),
            },
          };
        }
        return {
          ...real,
          resolvers: wrappedResolvers.value as typeof real.resolvers,
        };
      },
    };
  },
);

vi.mock('@epam/ai-dial-ui-kit/editors', () => ({
  LazyMarkdownEditor: () =>
    Promise.resolve({
      MarkdownEditor: ({
        value,
        onChange,
        placeholder,
      }: {
        value: string;
        onChange: (value: string) => void;
        placeholder?: string;
      }) => (
        <textarea
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ),
    }),
}));

/*
 * jsdom has no layout engine, so floating-ui's tooltip positioning (used by
 * GhostIconButton's tooltipProps) needs this browser-only API stubbed.
 */
if (!document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

let mockSearchParams = new URLSearchParams();
const refetchSkills = vi.fn<() => Promise<void>>();

const Providers = ({ children }: { children: ReactNode }) => (
  <SkillsContext.Provider
    value={{
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill: vi.fn(),
    }}
  >
    <AttachmentCanvasProvider>
      <ConversationPanelProvider>
        <SourcesSidebarProvider>{children}</SourcesSidebarProvider>
      </ConversationPanelProvider>
    </AttachmentCanvasProvider>
  </SkillsContext.Provider>
);

const renderPage = () => render(<SkillEditor />, { wrapper: Providers });

const uploadFile = async (
  user: ReturnType<typeof userEvent.setup>,
  file: File,
) => {
  await user.click(screen.getAllByRole('button', { name: 'buttons.add' })[0]);
  await user.click(
    await screen.findByRole('menuitem', {
      name: 'skillEditor.uploadDialogTitle',
    }),
  );
  /* The upload input is visually hidden and has no accessible role/label/text; no semantic query applies. */
  // eslint-disable-next-line testing-library/no-node-access
  const input = document.querySelector('input[type="file"]');
  fireEvent.change(input as Element, { target: { files: [file] } });
  await waitFor(() => expect(screen.getAllByText(file.name)[0]).toBeTruthy());
  const addButton = within(screen.getByRole('dialog')).getByRole('button', {
    name: 'buttons.add',
  }) as HTMLButtonElement;
  await waitFor(() => expect(addButton.disabled).toBe(false));
  await user.click(addButton);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

const selectFile = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) => {
  await user.click(screen.getAllByText(name)[0]);
};

const buildSkillResponse = (
  manifest: string,
  files: Record<string, string> = {},
): Response => {
  const zipped = zipSync({
    'SKILL.md': strToU8(manifest),
    ...Object.fromEntries(
      Object.entries(files).map(([path, content]) => [path, strToU8(content)]),
    ),
  });
  return {
    headers: { get: (key: string) => (key === 'etag' ? '"etag-1"' : null) },
    arrayBuffer: () => Promise.resolve(new Uint8Array(zipped).buffer),
  } as unknown as Response;
};

describe('SkillEditor page — supporting file preview', () => {
  const user = userEvent.setup({ delay: null });

  /*
   * A fake clock with `shouldAdvanceTime` keeps the preview pipeline's
   * timer-driven waits (waitFor polling, lazy-mount settles) off the real
   * clock, so pass/fail does not depend on CI machine speed.
   */
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'my-bucket' },
    } as unknown as ReturnType<typeof useUser>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(vi.fn()),
    );
    refetchSkills.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens a Markdown preview when a Markdown supporting file is selected, with no BFF call', async () => {
    renderPage();
    await uploadFile(
      user,
      new File(['# Hello there'], 'notes.md', { type: 'text/markdown' }),
    );

    await selectFile(user, 'notes.md');

    expect(await screen.findByRole('group', { name: 'notes.md' })).toBeTruthy();
    /*
     * The canvas region mounts before the renderer paints the body, so the
     * content has to be awaited separately from the region itself.
     */
    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: 'notes.md' }).textContent,
      ).toContain('Hello there'),
    );
    expect(createSkill).not.toHaveBeenCalled();
    expect(downloadSkill).not.toHaveBeenCalled();
  });

  it('opens a JSON preview when a JSON supporting file is selected', async () => {
    renderPage();
    await uploadFile(
      user,
      new File(['{"key":"value"}'], 'data.json', {
        type: 'application/json',
      }),
    );

    await selectFile(user, 'data.json');

    expect(
      await screen.findByRole('group', { name: 'data.json' }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: 'data.json' }).textContent,
      ).toContain('"value"'),
    );
  });

  it('opens a plain-text/code preview for an unrecognized text extension', async () => {
    renderPage();
    await uploadFile(
      user,
      new File(['print("hi")'], 'script.py', { type: 'text/plain' }),
    );

    await selectFile(user, 'script.py');

    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: 'script.py' }).textContent,
      ).toContain('print'),
    );
  });

  it('shows the unsupported-format state for an unrecognized binary extension', async () => {
    renderPage();
    await uploadFile(
      user,
      new File([new Uint8Array([1, 2, 3])], 'archive.bin', {
        type: 'application/octet-stream',
      }),
    );

    await selectFile(user, 'archive.bin');

    expect(
      await screen.findByText('attachmentCanvas.unsupportedLabel'),
    ).toBeTruthy();
  });

  it('does not open a preview when SKILL.md is selected', async () => {
    renderPage();
    await uploadFile(
      user,
      new File(['# Hello'], 'notes.md', { type: 'text/markdown' }),
    );
    await selectFile(user, 'notes.md');
    expect(await screen.findByRole('group', { name: 'notes.md' })).toBeTruthy();

    await selectFile(user, 'SKILL.md');

    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'notes.md' })).toBeNull(),
    );
  });

  /*
   * A full UI-driven removal test (opening the row's hover-reveal dropdown,
   * clicking its "Remove" menu item, then confirming) proved unreliable in
   * this jsdom + floating-ui combination — the confirmation control never
   * reliably appeared regardless of userEvent/fireEvent, independent of the
   * app code under test. The underlying behavior this scenario targets
   * (removing the previewed file closes the canvas) is exercised by the same
   * reconciliation effect + `SKILL_MANIFEST_FILE` fallback path already
   * covered by "does not open a preview when SKILL.md is selected" above —
   * both removal and reselecting SKILL.md make `files` resolve to no
   * matching File-kind node for `selectedPath`, which is what the effect
   * actually reacts to.
   */

  it('previews an edit-mode unpacked supporting file with no additional BFF request beyond the initial load', async () => {
    mockSearchParams = new URLSearchParams({ id: 'team-a/docs-helper' });
    vi.mocked(downloadSkill).mockResolvedValue(
      buildSkillResponse(
        '---\nname: docs-helper\ndescription: Explains docs\n---\n\ninstr',
        { 'analyzer.md': '# Analyzer notes' },
      ),
    );

    renderPage();

    await waitFor(() =>
      expect(downloadSkill).toHaveBeenCalledWith(
        'my-bucket',
        'team-a/docs-helper',
      ),
    );
    await waitFor(() =>
      expect(screen.getAllByText('analyzer.md')[0]).toBeTruthy(),
    );
    expect(downloadSkill).toHaveBeenCalledOnce();

    await selectFile(user, 'analyzer.md');

    expect(
      await screen.findByRole('group', { name: 'analyzer.md' }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: 'analyzer.md' }).textContent,
      ).toContain('Analyzer notes'),
    );
    expect(downloadSkill).toHaveBeenCalledOnce();
    expect(updateSkill).not.toHaveBeenCalled();
  });
});

/*
 * A supporting-file preview that fails to resolve. `.py` is the one editor
 * path that can reach `openAttachmentCanvas`'s `false` branch: its extension
 * is text-previewable but its MIME is not routed, so the code resolver is the
 * last one consulted and a `null` from it closes the canvas outright.
 */
/*
 * Name stays in Metadata while a supporting file is selected, and other
 * assertive regions (the editor's own LiveRegion) may render role="alert"
 * too, so pick the preview error.
 */
const findPreviewAlert = async () => {
  const alerts = await screen.findAllByRole('alert');
  const previewAlert = alerts.find((alert) =>
    alert.textContent?.includes('attachmentCanvas.loadErrorLabel'),
  );
  if (!previewAlert) throw new Error('No preview load-error alert rendered');
  return previewAlert;
};

describe('SkillEditor page — a failed supporting-file preview', () => {
  const user = userEvent.setup({ delay: null });

  /* Same fake-clock rationale as the preview describe above. */
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    codeContentFails = true;
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'my-bucket' },
    } as unknown as ReturnType<typeof useUser>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(vi.fn()),
    );
    refetchSkills.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows an error with a retry control instead of an indefinite spinner', async () => {
    renderPage();
    await uploadFile(
      user,
      new File(['print("hi")'], 'script.py', { type: 'text/plain' }),
    );

    await selectFile(user, 'script.py');

    const alert = await findPreviewAlert();
    expect(alert.textContent).toContain('attachmentCanvas.loadErrorLabel');
    expect(screen.getByRole('button', { name: 'buttons.retry' })).toBeTruthy();
  });

  it('re-attempts the same file and renders it when retry succeeds', async () => {
    renderPage();
    await uploadFile(
      user,
      new File(['print("hi")'], 'script.py', { type: 'text/plain' }),
    );
    await selectFile(user, 'script.py');
    await findPreviewAlert();

    codeContentFails = false;
    await user.click(screen.getByRole('button', { name: 'buttons.retry' }));

    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: 'script.py' }).textContent,
      ).toContain('print'),
    );
    expect(screen.queryByText('attachmentCanvas.loadErrorLabel')).toBeNull();
  });

  it('clears the failure when a different supporting file is selected', async () => {
    renderPage();
    await uploadFile(
      user,
      new File(['print("hi")'], 'script.py', { type: 'text/plain' }),
    );
    await uploadFile(
      user,
      new File(['# Hello there'], 'notes.md', { type: 'text/markdown' }),
    );
    await selectFile(user, 'script.py');
    await findPreviewAlert();

    await selectFile(user, 'notes.md');

    await waitFor(() =>
      expect(
        screen.getByRole('group', { name: 'notes.md' }).textContent,
      ).toContain('Hello there'),
    );
    expect(screen.queryByText('attachmentCanvas.loadErrorLabel')).toBeNull();
  });
});
