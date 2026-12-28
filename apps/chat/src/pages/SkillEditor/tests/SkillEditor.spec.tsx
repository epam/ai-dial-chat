import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import {
  isResourceCreateAdapter,
  type ResourceSaveAdapter,
  ResourceSaveOutcome,
  type ResourceSaveResult,
} from '@epam/ai-dial-chat-hooks/catalog';
import { OrgUnitsStatus } from '@epam/ai-dial-chat-hooks/utils';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { strToU8, zipSync } from 'fflate';
import { StrictMode, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUser } from '../../../context/auth/UserContext';
import { useNotification } from '../../../context/NotificationContext';
import { useSkills } from '../../../context/SkillsContext';
import {
  resetCatalogCreationState,
  setCatalogCreationState,
} from '../../../context/tests/catalog-creation-state';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import {
  createSkill,
  downloadSkill,
  downloadSkillFile,
  listSkillFiles,
  updateSkill,
} from '../../../server-api/skills.api';
import SkillEditor from '../SkillEditor';

/*
 * Every test in this file drives the full upload pipeline (dialog, file
 * input, upload, zip re-pack of the skill bundle) before asserting — the
 * file takes ~60s even on an idle machine. Under a fully parallel suite
 * run the worker can be loaded enough that the 5s default test timeout is
 * exceeded on otherwise-green tests (observed on the createSkill case,
 * which passes standalone), so double the budget for this file only.
 * Mirrors SkillEditorPreview.spec.tsx's own bump.
 */
vi.setConfig({ testTimeout: 10_000 });

const buildSkillResponse = (
  manifest: string,
  etag: string | null = '"etag-1"',
  files: Record<string, string> = {},
): Response => {
  const zipped = zipSync({
    'SKILL.md': strToU8(manifest),
    ...Object.fromEntries(
      Object.entries(files).map(([path, content]) => [path, strToU8(content)]),
    ),
  });
  return {
    headers: { get: (key: string) => (key === 'etag' ? etag : null) },
    arrayBuffer: () => Promise.resolve(new Uint8Array(zipped).buffer),
  } as unknown as Response;
};

const mockNavigate = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams, vi.fn()],
}));

/* The router-level guard is covered by its own spec; here only its wiring is. */
const mockAllowNextNavigation = vi.fn();
const mockUseBuilderLeaveGuard = vi.fn((_options: { isDirty: boolean }) => ({
  allowNextNavigation: mockAllowNextNavigation,
}));
vi.mock('../../../hooks/unsaved-changes/useBuilderLeaveGuard', () => ({
  useBuilderLeaveGuard: (options: { isDirty: boolean }) =>
    mockUseBuilderLeaveGuard(options),
}));
const getReportedDirty = () =>
  mockUseBuilderLeaveGuard.mock.lastCall?.[0].isDirty;

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('../../../context/auth/UserContext', () => ({
  useUser: vi.fn(),
}));

const mockUnitRights = {
  canEdit: vi.fn((_url: string, _type: string) => false),
  isEnabled: false,
  refresh: vi.fn(),
  status: 'idle' as string,
};
vi.mock('../../../hooks/useCanEditUnitEntity', () => ({
  useCanEditUnitEntity: () => mockUnitRights,
}));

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

vi.mock('../../../context/SkillsContext', () => ({
  useSkills: vi.fn(),
}));

vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-attachment-canvas')>();
  const beginRequest = () => () => true;
  return {
    ...actual,
    useLatestCanvasRequest: () => beginRequest,
    useAttachmentCanvas: () => ({
      isOpen: false,
      isLoading: false,
      content: { type: actual.AttachmentContentType.PlainText, text: '' },
      fileName: undefined,
      attachmentId: undefined,
      openCanvasLoading: vi.fn(),
      openCanvas: vi.fn(),
      closeCanvas: vi.fn(),
    }),
    useOpenAttachmentCanvas: () => ({ openAttachmentCanvas: vi.fn() }),
  };
});

vi.mock('../../../hooks/attachment/useAttachmentCanvasResolvers', () => ({
  useAttachmentCanvasResolvers: () => ({ resolvers: {}, options: {} }),
}));

vi.mock('../../../server-api/skills.api', () => ({
  moveSkill: vi.fn(),
  createSkill: vi.fn(),
  updateSkill: vi.fn(),
  downloadSkill: vi.fn(),
  downloadSkillFile: vi.fn(),
  listSkillFiles: vi.fn(),
}));

/*
 * The Save panel is covered by its own spec; this stub runs the page's adapter
 * for real — a create into the root folder, an edit in place — and shows a
 * failed write as plain text, the way the panel does.
 */
vi.mock(
  '../../../components/ResourceSavePanelContainer/ResourceSavePanelContainer',
  () => ({
    default: (props: {
      isOpen: boolean;
      adapter: ResourceSaveAdapter;
      onSaved: (result: ResourceSaveResult) => void;
    }) => {
      const [saveError, setSaveError] = useState('');
      const handleFinish = async () => {
        setSaveError('');
        const { adapter } = props;
        const isCreated = isResourceCreateAdapter(adapter);
        try {
          const { id } = isResourceCreateAdapter(adapter)
            ? await adapter.createIn([])
            : await adapter.saveInPlace();
          props.onSaved({
            outcome: ResourceSaveOutcome.Saved,
            savedId: id,
            isCreated,
            isNewVersion: false,
            isPublished: false,
            isWrittenToOrgUnit: false,
          });
        } catch (err) {
          setSaveError(err instanceof Error ? err.message : String(err));
        }
      };
      return props.isOpen ? (
        <div role="dialog" aria-label="Save panel">
          <button onClick={handleFinish}>Finish save</button>
          <p>{saveError}</p>
        </div>
      ) : null;
    },
  }),
);

/*
 * Only `LazyMarkdownEditor` is stubbed: the real `@uiw/react-md-editor` chunk
 * it lazily loads pulls in a `.css` import that this project's plain (non-nx)
 * Vitest invocation can't transform, mirroring the same stub the library's
 * own `SkillEditor.spec.tsx` uses for the same reason. Every other ui-kit
 * component (`Input`, `Textarea`, `ErrorText`, buttons, …) stays real.
 */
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
 * jsdom has no layout engine, so floating-ui's positioning (used by the file
 * row's hover-reveal Dropdown) needs this browser-only API stubbed.
 */
if (!document.elementFromPoint) {
  document.elementFromPoint = () => null;
}

const showNotification = vi.fn();
const refetchSkills = vi.fn<() => Promise<void>>();

const openUploadDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getAllByRole('button', { name: 'buttons.add' })[0]);
  await user.click(
    await screen.findByRole('menuitem', {
      name: 'skillEditor.uploadDialogTitle',
    }),
  );
};

const stageFile = (file: File) => {
  /* The upload input is visually hidden and has no accessible role/label/text; no semantic query applies. */
  // eslint-disable-next-line testing-library/no-node-access
  const input = document.querySelector('input[type="file"]');
  fireEvent.change(input as Element, { target: { files: [file] } });
};

const confirmUpload = async (user: ReturnType<typeof userEvent.setup>) => {
  const button = () =>
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'buttons.add',
    }) as HTMLButtonElement;
  await waitFor(() => expect(button().disabled).toBe(false));
  await user.click(button());
};

/* The editor keeps its alert region mounted, so "no alert" means every region is empty. */
const alertText = () =>
  screen
    .queryAllByRole('alert')
    .map((region) => region.textContent)
    .join('');

/*
 * The library renders the Cancel/Create pair twice (once in the desktop
 * header row, once in the mobile sticky footer) and toggles visibility with
 * Tailwind `desktop:`/`mobile:` classes — jsdom applies no layout, so both
 * copies are present in the DOM at once. Either copy calls the same handler,
 * so tests interact with the first match.
 */
const getCancelButton = () =>
  screen.getAllByRole('button', { name: 'buttons.cancel' })[0];
const getCreateButton = () =>
  screen.getAllByRole('button', { name: 'buttons.create' })[0];
const getSaveButton = () =>
  screen.getAllByRole('button', { name: 'buttons.save' })[0];

const findSavePanel = () => screen.findByRole('dialog', { name: 'Save panel' });

/* Presses the editor's Create/Save, then finishes the save in the Save panel it opens. */
const saveThroughPanel = async (
  user: ReturnType<typeof userEvent.setup>,
  editorButton: HTMLElement,
) => {
  await user.click(editorButton);
  const panel = await findSavePanel();
  await user.click(within(panel).getByRole('button', { name: 'Finish save' }));
  return panel;
};

/* In the panel flow the panel, not the editor, reports a successful save. */
const expectNoEditorSuccessNotification = () =>
  expect(showNotification).not.toHaveBeenCalledWith(
    expect.objectContaining({ variant: 'success' }),
  );

/*
 * The `Input`/`Textarea`/`MarkdownEditor` fields render their `labelProps`
 * text as a visible sibling label, not as the input's accessible name (a
 * ui-kit gap outside this app-adapter's scope, per `a11y.md`'s scope
 * boundary) — placeholder text is the only reliable, unique selector here.
 */
const fillRequiredFields = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  description: string,
  instructions = 'Do the thing.',
) => {
  await user.type(
    screen.getByPlaceholderText('skillEditor.namePlaceholder'),
    name,
  );
  await user.type(
    screen.getByPlaceholderText('skillEditor.descriptionPlaceholder'),
    description,
  );
  if (instructions) {
    const instructionsField = await screen.findByPlaceholderText(
      'skillEditor.instructionsPlaceholder',
    );
    await user.type(instructionsField, instructions);
  }
};

/*
 * Per-keystroke typing into the full editor form runs close to the 5s default
 * when the whole suite shares the CPU, so this file gets extra headroom.
 */
describe('SkillEditor page', { timeout: 15000 }, () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'my-bucket' },
    } as unknown as ReturnType<typeof useUser>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    refetchSkills.mockResolvedValue(undefined);
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill: vi.fn(),
    });
    vi.mocked(createSkill).mockResolvedValue({
      etag: 'etag-1',
    } as unknown as Awaited<ReturnType<typeof createSkill>>);
  });

  it('renders a recoverable error and never uploads when the bucket is missing', () => {
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: '' },
    } as unknown as ReturnType<typeof useUser>);

    render(<SkillEditor />);

    expect(
      screen.getByRole('region', { name: 'skillEditor.bucketMissingTitle' }),
    ).toBeTruthy();
    expect(screen.getByText('skillEditor.bucketMissingMessage')).toBeTruthy();
    expect(createSkill).not.toHaveBeenCalled();
  });

  it('navigates to the Catalog route on cancel', async () => {
    render(<SkillEditor />);

    await user.click(getCancelButton());

    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
  });

  it('offers every add action in the Files pane Add menu', async () => {
    render(<SkillEditor />);

    await user.click(screen.getAllByRole('button', { name: 'buttons.add' })[0]);
    const menu = await screen.findByRole('menu');

    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([
      'skillEditor.createFolder',
      'skillEditor.uploadDialogTitle',
      'skillEditor.uploadArchive',
      'skillEditor.openFileSystem',
    ]);
  });

  it('cancels immediately with no API call', async () => {
    render(<SkillEditor />);

    await user.click(getCancelButton());

    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
    expect(createSkill).not.toHaveBeenCalled();
  });

  it('opens the Save panel on Create, creates the skill under its normalized name, and navigates to it once saved', async () => {
    render(<SkillEditor />);

    await fillRequiredFields(
      user,
      'Good Morning Breakfast',
      'Says good morning',
      '# Instructions',
    );
    await user.click(getCreateButton());

    await findSavePanel();
    expect(createSkill).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Finish save' }));

    await waitFor(() =>
      expect(createSkill).toHaveBeenCalledWith(
        'my-bucket',
        'good-morning-breakfast',
        expect.stringContaining('# Instructions'),
        [],
        [],
      ),
    );

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        '/catalog?itemId=skills%2Fmy-bucket%2Fgood-morning-breakfast',
      ),
    );
    expectNoEditorSuccessNotification();
    /* The post-save exit must not be intercepted by the leave guard. */
    expect(mockAllowNextNavigation).toHaveBeenCalledOnce();
    expect(mockAllowNextNavigation.mock.invocationCallOrder[0]).toBeLessThan(
      mockNavigate.mock.invocationCallOrder[0],
    );
  });

  it('refreshes the skill catalog before navigating after create', async () => {
    refetchSkills.mockImplementationOnce(async () => {
      expect(createSkill).toHaveBeenCalledOnce();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
    render(<SkillEditor />);

    await fillRequiredFields(
      user,
      'New Catalog Skill',
      'Must appear immediately',
    );
    await saveThroughPanel(user, getCreateButton());

    await waitFor(() => expect(refetchSkills).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        '/catalog?itemId=skills%2Fmy-bucket%2Fnew-catalog-skill',
      ),
    );
  });

  it('blocks submission with a required-field error when Instructions is empty', async () => {
    render(<SkillEditor />);

    await fillRequiredFields(
      user,
      'Good Morning Breakfast',
      'Says good morning',
      '',
    );
    await user.click(getCreateButton());

    await waitFor(() =>
      expect(screen.getAllByText('skillEditor.error.required')[0]).toBeTruthy(),
    );
    expect(createSkill).not.toHaveBeenCalled();
  });

  it('flags a pasted SKILL.md front matter before any submit and keeps the typed Name/Description', async () => {
    render(<SkillEditor />);

    await user.type(
      screen.getByPlaceholderText('skillEditor.namePlaceholder'),
      'my-copy',
    );
    await user.type(
      screen.getByPlaceholderText('skillEditor.descriptionPlaceholder'),
      'My own description',
    );
    const instructions = await screen.findByPlaceholderText(
      'skillEditor.instructionsPlaceholder',
    );
    await user.click(instructions);
    await user.paste(
      '---\nname: pdf\ndisplay_name: PDF Tools\ndescription: Work with PDFs\n---\n\n# PDF Tools',
    );

    expect(
      await screen.findByText('skillEditor.error.instructionsFrontmatter'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('my-copy')).toBeTruthy();
    expect(screen.getByDisplayValue('My own description')).toBeTruthy();
    expect(createSkill).not.toHaveBeenCalled();
  });

  it('blocks Create while the front-matter error stands, and lets it through once removed', async () => {
    render(<SkillEditor />);

    await fillRequiredFields(user, 'my-copy', 'My own description', '');
    const instructions = await screen.findByPlaceholderText(
      'skillEditor.instructionsPlaceholder',
    );
    await user.click(instructions);
    await user.paste('---\nname: pdf\n---\n\n# PDF Tools');
    await user.click(getCreateButton());

    expect(
      await screen.findByText('skillEditor.error.instructionsFrontmatter'),
    ).toBeTruthy();
    expect(createSkill).not.toHaveBeenCalled();

    await user.clear(instructions);
    await user.type(instructions, '# PDF Tools');

    await waitFor(() =>
      expect(
        screen.queryByText('skillEditor.error.instructionsFrontmatter'),
      ).toBeNull(),
    );
    await saveThroughPanel(user, getCreateButton());

    await waitFor(() => expect(createSkill).toHaveBeenCalledOnce());
    const manifest = vi.mocked(createSkill).mock.calls[0][2];
    expect(manifest.split(/^---[ \t]*$/m)).toHaveLength(3);
  });

  it('does not flag a SKILL.md imported through the upload dialog', async () => {
    render(<SkillEditor />);
    const manifestFile = new File(
      ['---\nname: good-morning\ndescription: A greeting skill\n---\n\nDo it.'],
      'SKILL.md',
    );

    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);

    expect(await screen.findByDisplayValue('good-morning')).toBeTruthy();
    expect(
      screen.queryByText('skillEditor.error.instructionsFrontmatter'),
    ).toBeNull();
  });

  it('shows the naming conflict in the Save panel and stays on the editor when createSkill rejects with 409', async () => {
    vi.mocked(createSkill).mockRejectedValue({
      response: { status: 409, json: () => Promise.resolve({}) },
    });

    render(<SkillEditor />);
    await fillRequiredFields(
      user,
      'Good Morning Breakfast',
      'Says good morning',
    );
    const panel = await saveThroughPanel(user, getCreateButton());

    expect(
      await within(panel).findByText('skillEditor.error.nameConflict'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('Good Morning Breakfast')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each([
    [413, 'skillEditor.error.archiveTooLarge'],
    [503, 'skillEditor.error.serviceUnavailable'],
  ])(
    'shows a %s upload failure as its documented message in the Save panel and keeps field values',
    async (status, expectedKey) => {
      vi.mocked(createSkill).mockRejectedValue({
        response: {
          status,
          json: () => Promise.resolve({ message: 'error' }),
        },
      });

      render(<SkillEditor />);
      await fillRequiredFields(
        user,
        'Good Morning Breakfast',
        'Says good morning',
      );
      const panel = await saveThroughPanel(user, getCreateButton());

      expect(await within(panel).findByText(expectedKey)).toBeTruthy();
      expect(screen.getByDisplayValue('Good Morning Breakfast')).toBeTruthy();
      expect(mockNavigate).not.toHaveBeenCalled();
    },
  );

  it('shows the BFF-forwarded message of a 400 upload failure in the Save panel and keeps field values', async () => {
    vi.mocked(createSkill).mockRejectedValue({
      response: {
        status: 400,
        json: () =>
          Promise.resolve({
            message: 'Skill must contain a SKILL.md at its root',
          }),
      },
    });

    render(<SkillEditor />);
    await fillRequiredFields(
      user,
      'Good Morning Breakfast',
      'Says good morning',
    );
    const panel = await saveThroughPanel(user, getCreateButton());

    expect(
      await within(panel).findByText(
        'Skill must contain a SKILL.md at its root',
      ),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('Good Morning Breakfast')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('falls back to the generic path-invalid message in the Save panel on a 400 with no server message', async () => {
    vi.mocked(createSkill).mockRejectedValue({
      response: {
        status: 400,
        json: () => Promise.resolve({}),
      },
    });

    render(<SkillEditor />);
    await fillRequiredFields(
      user,
      'Good Morning Breakfast',
      'Says good morning',
    );
    const panel = await saveThroughPanel(user, getCreateButton());

    expect(
      await within(panel).findByText('skillEditor.error.pathInvalid'),
    ).toBeTruthy();
  });

  it('sends the same request payload when Save is finished again in the panel after a 503', async () => {
    vi.mocked(createSkill).mockRejectedValueOnce({
      response: {
        status: 503,
        json: () => Promise.resolve({ message: 'unavailable' }),
      },
    });

    render(<SkillEditor />);
    await fillRequiredFields(
      user,
      'Good Morning Breakfast',
      'Says good morning',
    );
    const panel = await saveThroughPanel(user, getCreateButton());

    expect(
      await within(panel).findByText('skillEditor.error.serviceUnavailable'),
    ).toBeTruthy();

    await user.click(
      within(panel).getByRole('button', { name: 'Finish save' }),
    );

    await waitFor(() => expect(createSkill).toHaveBeenCalledTimes(2));
    expect(vi.mocked(createSkill).mock.calls[1]).toEqual(
      vi.mocked(createSkill).mock.calls[0],
    );
    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith(
        '/catalog?itemId=skills%2Fmy-bucket%2Fgood-morning-breakfast',
      ),
    );
  });

  it('keeps Create/Cancel present and enabled at the default (desktop) breakpoint', () => {
    render(<SkillEditor />);

    expect((getCancelButton() as HTMLButtonElement).disabled).toBe(false);
    expect((getCreateButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows an inline error and adds nothing for a supporting file over the 1 MB limit', async () => {
    render(<SkillEditor />);
    const oversizedFile = new File([new Uint8Array(1_048_577)], 'oversized.md');

    await openUploadDialog(user);
    stageFile(oversizedFile);

    expect(
      await screen.findByText('skillEditor.error.fileTooLarge'),
    ).toBeTruthy();
    expect(
      (
        within(screen.getByRole('dialog')).getByRole('button', {
          name: 'buttons.add',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it('accepts a supporting file at exactly the 1 MB limit', async () => {
    render(<SkillEditor />);
    const file = new File([new Uint8Array(1_048_576)], 'fits.md');

    await openUploadDialog(user);
    stageFile(file);
    await waitFor(() => expect(screen.getAllByText('fits.md')[0]).toBeTruthy());
    await confirmUpload(user);

    await waitFor(() => expect(screen.getAllByText('fits.md')[0]).toBeTruthy());
  });

  it('a valid SKILL.md import populates the form when the form is clean', async () => {
    render(<SkillEditor />);
    const manifestFile = new File(
      ['---\nname: good-morning\ndescription: A greeting skill\n---\n\nDo it.'],
      'SKILL.md',
    );

    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);

    expect(
      screen.queryByText('skillEditor.manifestImportConfirmTitle'),
    ).toBeNull();
    expect(await screen.findByDisplayValue('good-morning')).toBeTruthy();
    expect(screen.getByDisplayValue('A greeting skill')).toBeTruthy();
  });

  it('asks for confirmation before importing SKILL.md over a dirty form', async () => {
    render(<SkillEditor />);
    await user.type(
      screen.getByPlaceholderText('skillEditor.namePlaceholder'),
      'my-draft',
    );
    const manifestFile = new File(
      ['---\nname: good-morning\ndescription: A greeting skill\n---\n\nDo it.'],
      'SKILL.md',
    );

    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);

    expect(
      await screen.findByText('skillEditor.manifestImportConfirmTitle'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('my-draft')).toBeTruthy();

    await user.click(
      screen.getByRole('button', {
        name: 'buttons.replace',
      }),
    );

    expect(await screen.findByDisplayValue('good-morning')).toBeTruthy();
  });

  it('shows a dedicated message and keeps the batch staged when a manifest import is declined', async () => {
    render(<SkillEditor />);
    await user.type(
      screen.getByPlaceholderText('skillEditor.namePlaceholder'),
      'my-draft',
    );
    const manifestFile = new File(
      ['---\nname: good-morning\ndescription: A greeting skill\n---\n\nDo it.'],
      'SKILL.md',
    );

    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);

    const confirmationDialog = await screen.findByRole('dialog', {
      name: 'skillEditor.manifestImportConfirmTitle',
    });
    await user.click(
      within(confirmationDialog).getByRole('button', {
        name: 'buttons.cancel',
      }),
    );

    expect(
      await screen.findByText('skillEditor.error.manifestImportDeclined'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('my-draft')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('preserves unknown frontmatter fields from an imported SKILL.md on create', async () => {
    render(<SkillEditor />);
    const manifestFile = new File(
      [
        '---\nname: good-morning\ndescription: A greeting skill\nversion: "1.0.0"\n---\n\nDo it.',
      ],
      'SKILL.md',
    );

    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);
    expect(await screen.findByDisplayValue('good-morning')).toBeTruthy();

    await saveThroughPanel(user, getCreateButton());

    await waitFor(() => expect(createSkill).toHaveBeenCalledOnce());
    const sentManifest = vi.mocked(createSkill).mock.calls[0][2];
    expect(sentManifest).toContain('1.0.0');
  });

  it('sends a batch-added supporting file in filePaths/files, with SKILL.md never included', async () => {
    render(<SkillEditor />);
    const manifestFile = new File(
      ['---\nname: good-morning\ndescription: A greeting skill\n---\n\nDo it.'],
      'SKILL.md',
    );
    const supportingFile = new File(['notes body'], 'notes.md');

    await openUploadDialog(user);
    stageFile(manifestFile);
    stageFile(supportingFile);
    await waitFor(() =>
      expect(screen.getAllByText('notes.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);
    expect(await screen.findByDisplayValue('good-morning')).toBeTruthy();

    await saveThroughPanel(user, getCreateButton());

    await waitFor(() =>
      expect(createSkill).toHaveBeenCalledWith(
        'my-bucket',
        'good-morning',
        expect.stringContaining('Do it.'),
        ['notes.md'],
        [expect.any(Blob)],
      ),
    );
  });

  it('stages and commits a dropped .zip file as an ordinary supporting file, with no unpacking', async () => {
    render(<SkillEditor />);
    await fillRequiredFields(user, 'my-skill', 'A skill');
    const zipFile = new File([new Uint8Array([1, 2, 3])], 'bundle.zip');

    await openUploadDialog(user);
    stageFile(zipFile);
    await waitFor(() =>
      expect(screen.getAllByText('bundle.zip')[0]).toBeTruthy(),
    );
    await confirmUpload(user);
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: 'skillEditor.uploadDialogTitle',
        }),
      ).toBeNull(),
    );
    await waitFor(() =>
      expect(screen.getAllByText('bundle.zip')[0]).toBeTruthy(),
    );

    await saveThroughPanel(user, getCreateButton());

    await waitFor(() =>
      expect(createSkill).toHaveBeenCalledWith(
        'my-bucket',
        'my-skill',
        expect.any(String),
        ['bundle.zip'],
        [expect.any(Blob)],
      ),
    );
  });
});

describe('SkillEditor page — edit mode', () => {
  const user = userEvent.setup({ delay: null });
  const manifest =
    '---\nname: docs-helper\ndescription: Explains docs\n---\n\ninstr';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(downloadSkillFile).mockReset();
    vi.mocked(listSkillFiles).mockReset();
    mockSearchParams = new URLSearchParams({ id: 'team-a/docs-helper' });
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'my-bucket' },
    } as unknown as ReturnType<typeof useUser>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    refetchSkills.mockResolvedValue(undefined);
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill: vi.fn(),
    });
  });

  it('downloads and populates the form when id is present', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);

    await waitFor(() =>
      expect(downloadSkill).toHaveBeenCalledWith(
        'my-bucket',
        'team-a/docs-helper',
      ),
    );
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
  });

  it('shows no front-matter error for a well-formed stored skill', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);

    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
    expect(
      screen.queryByText('skillEditor.error.instructionsFrontmatter'),
    ).toBeNull();
  });

  it('surfaces the front-matter error on opening a skill already stored with two blocks', async () => {
    const corrupt =
      '---\nname: docs-helper\ndescription: Explains docs\n---\n\n---\nname: pdf\ndescription: Work with PDFs\n---\n\n# PDF Tools';
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(corrupt));

    render(<SkillEditor />);

    expect(
      await screen.findByText('skillEditor.error.instructionsFrontmatter'),
    ).toBeTruthy();

    await user.click(getSaveButton());

    expect(updateSkill).not.toHaveBeenCalled();
  });

  it('opens only one ZIP request during the StrictMode setup-cleanup-setup cycle', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(
      <StrictMode>
        <SkillEditor />
      </StrictMode>,
    );

    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
    expect(downloadSkill).toHaveBeenCalledOnce();
    expect(downloadSkill).toHaveBeenCalledWith(
      'my-bucket',
      'team-a/docs-helper',
    );
  });

  it('loads and updates a writable shared skill in the owner bucket', async () => {
    mockSearchParams = new URLSearchParams({
      id: 'skills/owner-bucket/team-a/docs-helper',
    });
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));
    vi.mocked(updateSkill).mockResolvedValue({
      etag: 'etag-2',
    } as unknown as Awaited<ReturnType<typeof updateSkill>>);

    render(<SkillEditor />);

    await waitFor(() =>
      expect(downloadSkill).toHaveBeenCalledWith(
        'owner-bucket',
        'team-a/docs-helper',
      ),
    );
    await user.click(getSaveButton());

    await waitFor(() =>
      expect(updateSkill).toHaveBeenCalledWith(
        'owner-bucket',
        'team-a/docs-helper',
        expect.any(String),
        [],
        [],
        '"etag-1"',
      ),
    );
    /* A skill in another bucket saves in place; moving acts on the caller's own bucket only. */
    expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();
  });

  it('falls back to manifest and file endpoints when Core treats the ZIP path as a grouping folder', async () => {
    vi.mocked(downloadSkill).mockRejectedValue({
      response: { status: 400, json: () => Promise.resolve({}) },
    });
    vi.mocked(listSkillFiles).mockResolvedValue({
      bucket: 'my-bucket',
      path: 'team-a/docs-helper',
      items: [
        {
          bucket: 'my-bucket',
          name: 'SKILL.md',
          path: 'team-a/docs-helper/files/SKILL.md',
          url: 'skills/my-bucket/team-a/docs-helper/files/SKILL.md',
          nodeType: 'item',
          parentPath: 'team-a/docs-helper/files',
          etag: '"etag-1"',
        },
        {
          bucket: 'my-bucket',
          name: 'notes.md',
          path: 'team-a/docs-helper/files/docs/notes.md',
          url: 'skills/my-bucket/team-a/docs-helper/files/docs/notes.md',
          nodeType: 'item',
          parentPath: 'team-a/docs-helper/files/docs',
        },
      ],
    });
    vi.mocked(downloadSkillFile).mockImplementation(
      async (_bucket, _path, filePath) =>
        ({
          headers: {
            get: (key: string) =>
              key === 'etag' && filePath === 'SKILL.md' ? '"etag-1"' : null,
          },
          text: () => Promise.resolve(manifest),
          arrayBuffer: () =>
            Promise.resolve(new TextEncoder().encode('supporting').buffer),
        }) as unknown as Response,
    );

    render(<SkillEditor />);

    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
    expect(downloadSkillFile).toHaveBeenCalledWith(
      'my-bucket',
      'team-a/docs-helper',
      'SKILL.md',
    );
    expect(downloadSkillFile).toHaveBeenCalledWith(
      'my-bucket',
      'team-a/docs-helper',
      'docs/notes.md',
    );
  });

  it('shows a load error and does not populate the form when the ETag header is missing', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(
      buildSkillResponse(manifest, null),
    );

    render(<SkillEditor />);

    expect(await screen.findByText('skillEditor.loadError')).toBeTruthy();
    expect(screen.queryByDisplayValue('docs-helper')).toBeNull();
  });

  it('shows a forbidden state on a 403 load failure', async () => {
    vi.mocked(downloadSkill).mockRejectedValue({
      response: { status: 403, json: () => Promise.resolve({}) },
    });

    render(<SkillEditor />);

    expect(
      await screen.findByText('skillEditor.loadErrorForbidden'),
    ).toBeTruthy();
  });

  it('shows a not-found state on a 404 load failure', async () => {
    vi.mocked(downloadSkill).mockRejectedValue({
      response: { status: 404, json: () => Promise.resolve({}) },
    });

    render(<SkillEditor />);

    expect(
      await screen.findByText('skillEditor.loadErrorNotFound'),
    ).toBeTruthy();
  });

  it('retries the same load on Retry', async () => {
    vi.mocked(downloadSkill).mockRejectedValueOnce({
      response: { status: 503, json: () => Promise.resolve({}) },
    });
    vi.mocked(downloadSkill).mockResolvedValueOnce(
      buildSkillResponse(manifest),
    );

    render(<SkillEditor />);

    expect(
      await screen.findByRole('button', { name: 'buttons.retry' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'buttons.retry' }));

    await waitFor(() => expect(downloadSkill).toHaveBeenCalledTimes(2));
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
  });

  it('renders the Name field as disabled', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);

    await waitFor(() =>
      expect(
        (screen.getByDisplayValue('docs-helper') as HTMLInputElement).disabled,
      ).toBe(true),
    );
  });

  it('saves an own skill through the Save panel via updateSkill with the loaded ETag, then returns to the Catalog', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));
    vi.mocked(updateSkill).mockResolvedValue({
      etag: 'etag-2',
    } as unknown as Awaited<ReturnType<typeof updateSkill>>);

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    await user.click(getSaveButton());
    await findSavePanel();
    expect(updateSkill).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Finish save' }));

    await waitFor(() =>
      expect(updateSkill).toHaveBeenCalledWith(
        'my-bucket',
        'team-a/docs-helper',
        expect.any(String),
        [],
        [],
        '"etag-1"',
      ),
    );
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/catalog'));
    expect(refetchSkills).toHaveBeenCalledOnce();
    expectNoEditorSuccessNotification();
  });

  it('preserves an unknown frontmatter field on save', async () => {
    const manifestWithVersion =
      '---\nname: docs-helper\ndescription: Explains docs\nversion: "1.2.0"\n---\n\ninstr';
    vi.mocked(downloadSkill).mockResolvedValue(
      buildSkillResponse(manifestWithVersion),
    );
    vi.mocked(updateSkill).mockResolvedValue({
      etag: 'etag-2',
    } as unknown as Awaited<ReturnType<typeof updateSkill>>);

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    await saveThroughPanel(user, getSaveButton());

    await waitFor(() => expect(updateSkill).toHaveBeenCalledOnce());
    const sentManifest = vi.mocked(updateSkill).mock.calls[0][2];
    expect(sentManifest).toContain('1.2.0');
  });

  it('sends both the already-loaded and a batch-added supporting file, with SKILL.md never in filePaths', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(
      buildSkillResponse(manifest, '"etag-1"', {
        'existing.md': 'existing body',
      }),
    );
    vi.mocked(updateSkill).mockResolvedValue({
      etag: 'etag-2',
    } as unknown as Awaited<ReturnType<typeof updateSkill>>);

    render(<SkillEditor />);
    await waitFor(() =>
      expect(screen.getAllByText('existing.md')[0]).toBeTruthy(),
    );

    await openUploadDialog(user);
    stageFile(new File(['new body'], 'new.md'));
    await waitFor(() => expect(screen.getAllByText('new.md')[0]).toBeTruthy());
    await confirmUpload(user);
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: 'skillEditor.uploadDialogTitle',
        }),
      ).toBeNull(),
    );
    await waitFor(() => expect(screen.getAllByText('new.md')[0]).toBeTruthy());

    await saveThroughPanel(user, getSaveButton());

    await waitFor(() =>
      expect(updateSkill).toHaveBeenCalledWith(
        'my-bucket',
        'team-a/docs-helper',
        expect.any(String),
        expect.arrayContaining(['existing.md', 'new.md']),
        [expect.any(Blob), expect.any(Blob)],
        '"etag-1"',
      ),
    );
    const [, , , filePaths] = vi.mocked(updateSkill).mock.calls[0];
    expect(filePaths).not.toContain('SKILL.md');
  });

  it('shows the conflict in the Save panel and an explicit conflict state on a 412 save failure, with a working Reload latest', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));
    vi.mocked(updateSkill).mockRejectedValue({
      response: { status: 412, json: () => Promise.resolve({}) },
    });

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    const panel = await saveThroughPanel(user, getSaveButton());

    expect(
      await within(panel).findByText('skillEditor.conflictMessage'),
    ).toBeTruthy();
    expect(
      await screen.findByRole('button', {
        name: 'skillEditor.reloadLatestLabel',
      }),
    ).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('button', { name: 'skillEditor.reloadLatestLabel' }),
    );
    await user.click(screen.getByRole('button', { name: 'buttons.reload' }));

    await waitFor(() => expect(downloadSkill).toHaveBeenCalledTimes(2));
  });

  it('reports edits to the leave guard and leaves through a plain navigation on Cancel', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
    expect(getReportedDirty()).toBe(false);

    await user.type(
      screen.getByPlaceholderText('skillEditor.descriptionPlaceholder'),
      ' more',
    );
    expect(getReportedDirty()).toBe(true);

    await user.click(getCancelButton());

    /* The router-level guard intercepts this; the page shows no dialog itself. */
    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reports clean to the leave guard once an edit is reverted', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
    const description = screen.getByPlaceholderText(
      'skillEditor.descriptionPlaceholder',
    );

    await user.type(description, ' more');
    expect(getReportedDirty()).toBe(true);
    await user.type(description, '{Backspace}'.repeat(' more'.length));

    expect(getReportedDirty()).toBe(false);
  });

  it('cancels immediately with no confirmation when the form is unchanged', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    await user.click(getCancelButton());

    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
  });

  it('applies a matching-name SKILL.md import after confirmation, even with no unsaved edits', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    const manifestFile = new File(
      [
        '---\nname: docs-helper\ndescription: Updated description\n---\n\nNew instructions.',
      ],
      'SKILL.md',
    );
    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);

    expect(
      await screen.findByText('skillEditor.manifestImportConfirmTitle'),
    ).toBeTruthy();
    await user.click(
      screen.getByRole('button', {
        name: 'buttons.replace',
      }),
    );

    expect(await screen.findByDisplayValue('Updated description')).toBeTruthy();
    expect(screen.getByDisplayValue('docs-helper')).toBeTruthy();
  });

  it('rejects an imported SKILL.md whose name does not match the read-only skill name', async () => {
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    const manifestFile = new File(
      [
        '---\nname: a-different-name\ndescription: Updated description\n---\n\nNew instructions.',
      ],
      'SKILL.md',
    );
    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);

    expect(
      await screen.findByText('skillEditor.error.manifestNameMismatch'),
    ).toBeTruthy();
    expect(screen.getByDisplayValue('docs-helper')).toBeTruthy();
    expect(screen.queryByDisplayValue('Updated description')).toBeNull();
  });

  it('preserves unknown frontmatter fields on a confirmed SKILL.md import', async () => {
    const manifestWithVersion =
      '---\nname: docs-helper\ndescription: Explains docs\nversion: "2.0.0"\n---\n\ninstr';
    vi.mocked(downloadSkill).mockResolvedValue(
      buildSkillResponse(manifestWithVersion),
    );
    vi.mocked(updateSkill).mockResolvedValue({
      etag: 'etag-2',
    } as unknown as Awaited<ReturnType<typeof updateSkill>>);

    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    const manifestFile = new File(
      [
        '---\nname: docs-helper\ndescription: Updated description\n---\n\nNew instr',
      ],
      'SKILL.md',
    );
    await openUploadDialog(user);
    stageFile(manifestFile);
    await waitFor(() =>
      expect(screen.getAllByText('SKILL.md')[0]).toBeTruthy(),
    );
    await confirmUpload(user);
    expect(
      await screen.findByText('skillEditor.manifestImportConfirmTitle'),
    ).toBeTruthy();
    await user.click(
      screen.getByRole('button', {
        name: 'buttons.replace',
      }),
    );
    expect(await screen.findByDisplayValue('Updated description')).toBeTruthy();

    await saveThroughPanel(user, getSaveButton());

    await waitFor(() => expect(updateSkill).toHaveBeenCalledOnce());
    const sentManifest = vi.mocked(updateSkill).mock.calls[0][2];
    expect(sentManifest).toContain('2.0.0');
  });
});

describe('SkillEditor page — Back control and preview round trip', () => {
  const user = userEvent.setup({ delay: null });
  const manifest =
    '---\nname: docs-helper\ndescription: Explains docs\n---\n\ninstr';

  /*
   * The Back control's accessible name depends on the current selection —
   * `buttons.back` on the manifest view, `backToManifestAriaLabel` while a
   * supporting file is selected — so it is matched by either name here and
   * asserted explicitly in the dedicated accessible-name test.
   */
  const getBackButton = () =>
    screen.getByRole('button', {
      name: /^(buttons\.back|skillEditor\.backToManifestAriaLabel)$/,
    });

  const selectNode = async (name: string) => {
    await user.click(screen.getAllByText(name)[0]);
  };

  /* The manifest view is the only one that renders the Name field. */
  /* Name and Description stay in Metadata for every file, so the Setup heading tells the views apart. */
  const isManifestViewShown = () =>
    screen.queryByRole('heading', { name: 'SKILL.md' }) != null;

  const renderEditorWithSupportingFile = async () => {
    vi.mocked(downloadSkill).mockResolvedValue(
      buildSkillResponse(manifest, '"etag-1"', {
        'analyzer.md': '# Analyzer notes',
      }),
    );
    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getAllByText('analyzer.md')[0]).toBeTruthy(),
    );
  };

  const makeDirty = async () => {
    await user.type(
      screen.getByPlaceholderText('skillEditor.descriptionPlaceholder'),
      ' more',
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(downloadSkillFile).mockReset();
    vi.mocked(listSkillFiles).mockReset();
    mockSearchParams = new URLSearchParams({ id: 'team-a/docs-helper' });
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'my-bucket' },
    } as unknown as ReturnType<typeof useUser>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    refetchSkills.mockResolvedValue(undefined);
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill: vi.fn(),
    });
  });

  it('returns to the SKILL.md view instead of navigating when Back is activated on a clean form with a supporting file selected', async () => {
    await renderEditorWithSupportingFile();

    await selectNode('analyzer.md');
    await waitFor(() => expect(isManifestViewShown()).toBe(false));

    await user.click(getBackButton());

    await waitFor(() => expect(isManifestViewShown()).toBe(true));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('returns to the SKILL.md view with no confirmation when Back is activated on a dirty form with a supporting file selected', async () => {
    await renderEditorWithSupportingFile();
    await makeDirty();

    await selectNode('analyzer.md');
    await waitFor(() => expect(isManifestViewShown()).toBe(false));

    await user.click(getBackButton());

    await waitFor(() => expect(isManifestViewShown()).toBe(true));
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('describes returning to SKILL.md in the Back control accessible name while a supporting file is selected', async () => {
    await renderEditorWithSupportingFile();
    expect(screen.getByRole('button', { name: 'buttons.back' })).toBeTruthy();

    await selectNode('analyzer.md');

    expect(
      await screen.findByRole('button', {
        name: 'skillEditor.backToManifestAriaLabel',
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'buttons.back' })).toBeNull();
  });

  it('preserves edited manifest fields, uploaded files, and dirty state across a preview round trip', async () => {
    await renderEditorWithSupportingFile();
    await makeDirty();

    await openUploadDialog(user);
    stageFile(new File(['new body'], 'new.md'));
    await waitFor(() => expect(screen.getAllByText('new.md')[0]).toBeTruthy());
    await confirmUpload(user);
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', {
          name: 'skillEditor.uploadDialogTitle',
        }),
      ).toBeNull(),
    );

    await selectNode('new.md');
    await waitFor(() => expect(isManifestViewShown()).toBe(false));

    await user.click(getBackButton());

    await waitFor(() => expect(isManifestViewShown()).toBe(true));
    expect(screen.getByDisplayValue('Explains docs more')).toBeTruthy();
    expect(screen.getAllByText('new.md')[0]).toBeTruthy();
    expect(screen.getAllByText('analyzer.md')[0]).toBeTruthy();

    /* Still dirty: Back from the manifest view leaves, which the guard intercepts. */
    expect(getReportedDirty()).toBe(true);
    await user.click(getBackButton());
    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
  });

  it('leaves through a plain navigation on Back from the SKILL.md view while dirty', async () => {
    await renderEditorWithSupportingFile();
    await makeDirty();

    await user.click(getBackButton());

    expect(getReportedDirty()).toBe(true);
    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps Back from the SKILL.md view navigating immediately on a clean form', async () => {
    await renderEditorWithSupportingFile();

    await user.click(getBackButton());

    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
  });

  it('keeps Cancel an editor exit from a supporting-file preview while dirty', async () => {
    await renderEditorWithSupportingFile();
    await makeDirty();

    await selectNode('analyzer.md');
    await waitFor(() => expect(isManifestViewShown()).toBe(false));

    await user.click(getCancelButton());

    expect(getReportedDirty()).toBe(true);
    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
  });

  it('keeps Cancel an editor exit from a supporting-file preview on a clean form', async () => {
    await renderEditorWithSupportingFile();

    await selectNode('analyzer.md');
    await waitFor(() => expect(isManifestViewShown()).toBe(false));

    await user.click(getCancelButton());

    expect(mockNavigate).toHaveBeenCalledWith('/catalog');
  });
});

describe('SkillEditor page — creation permissions', { timeout: 15000 }, () => {
  const user = userEvent.setup({ delay: null });
  const manifest =
    '---\nname: docs-helper\ndescription: Explains docs\n---\n\ninstr';
  const denySkills = () =>
    setCatalogCreationState({
      allowedTypes: Object.values(CatalogCreationType).filter(
        (type) => type !== CatalogCreationType.Skill,
      ),
      restrictedSchemaIds: [],
    });

  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCreationState();
    mockSearchParams = new URLSearchParams();
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'my-bucket' },
    } as unknown as ReturnType<typeof useUser>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    refetchSkills.mockResolvedValue(undefined);
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill: vi.fn(),
    });
    vi.mocked(createSkill).mockResolvedValue({
      etag: 'etag-1',
    } as unknown as Awaited<ReturnType<typeof createSkill>>);
  });

  it.each([
    ['no id parameter', ''],
    ['an empty id parameter', 'id='],
  ])('shows the denied state for %s and mounts no form', (_label, search) => {
    denySkills();
    mockSearchParams = new URLSearchParams(search);
    render(<SkillEditor />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'catalog.creation.denied',
      }),
    ).toBeTruthy();
    expect(
      screen.queryByPlaceholderText('skillEditor.namePlaceholder'),
    ).toBeNull();
    expect(createSkill).not.toHaveBeenCalled();
  });

  it('blocks the create request when permission is lost while the form is open', async () => {
    render(<SkillEditor />);
    await fillRequiredFields(user, 'Helper', 'Helps');

    act(() => denySkills());
    await user.click(getCreateButton());

    expect(createSkill).not.toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'catalog.creation.denied' }),
    );
  });

  it('creates nothing from an open Save panel once the permission is lost and shows the denied text', async () => {
    render(<SkillEditor />);
    await fillRequiredFields(user, 'Helper', 'Helps');
    await user.click(getCreateButton());
    const panel = await findSavePanel();

    act(() => denySkills());
    await user.click(
      within(panel).getByRole('button', { name: 'Finish save' }),
    );

    expect(
      await within(panel).findByText('catalog.creation.denied'),
    ).toBeTruthy();
    expect(createSkill).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('loads and saves an existing own skill through the Save panel when creation is denied', async () => {
    denySkills();
    /* A bare path resolves to the user's own bucket, so the save goes through the panel. */
    mockSearchParams = new URLSearchParams({ id: 'team-a/docs-helper' });
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));
    vi.mocked(updateSkill).mockResolvedValue({
      etag: 'etag-2',
    } as unknown as Awaited<ReturnType<typeof updateSkill>>);
    render(<SkillEditor />);

    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
    await saveThroughPanel(user, getSaveButton());

    await waitFor(() => expect(updateSkill).toHaveBeenCalledOnce());
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/catalog'));
    expect(createSkill).not.toHaveBeenCalled();
    expect(alertText()).toBe('');
  });
});

describe('SkillEditor page — public skill inside an org unit', () => {
  const user = userEvent.setup({ delay: null });
  const PUBLIC_ID = 'skills/public/Delivery/Teams/docs-helper';
  const manifest =
    '---\nname: docs-helper\ndescription: Explains docs\n---\n\ninstr';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(downloadSkillFile).mockReset();
    vi.mocked(listSkillFiles).mockReset();
    mockUnitRights.isEnabled = false;
    mockUnitRights.status = OrgUnitsStatus.Idle;
    mockUnitRights.canEdit.mockReturnValue(false);
    mockSearchParams = new URLSearchParams({ id: PUBLIC_ID });
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'my-bucket' },
    } as unknown as ReturnType<typeof useUser>);
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    refetchSkills.mockResolvedValue(undefined);
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills,
      mergeSharedSkill: vi.fn(),
    });
    vi.mocked(downloadSkill).mockResolvedValue(buildSkillResponse(manifest));
    vi.mocked(updateSkill).mockResolvedValue({
      etag: '"etag-2"',
    } as unknown as Awaited<ReturnType<typeof updateSkill>>);
  });

  const allowEdit = () => {
    mockUnitRights.isEnabled = true;
    mockUnitRights.status = OrgUnitsStatus.Ready;
    mockUnitRights.canEdit.mockReturnValue(true);
  };

  it('keeps today’s refusal with the edit feature off: the editor does not open and nothing is read or written', () => {
    render(<SkillEditor />);

    expect(
      screen.getByRole('region', { name: 'skillEditor.bucketMissingTitle' }),
    ).toBeTruthy();
    expect(downloadSkill).not.toHaveBeenCalled();
    expect(updateSkill).not.toHaveBeenCalled();
  });

  it('shows a loading state, not the refusal, while the unit rights load, and no editor or request', () => {
    for (const status of [OrgUnitsStatus.Idle, OrgUnitsStatus.Loading]) {
      mockUnitRights.isEnabled = true;
      mockUnitRights.status = status;

      const { unmount } = render(<SkillEditor />);

      expect(screen.getByRole('img', { name: 'basic.loading' })).toBeTruthy();
      expect(
        screen.queryByRole('region', {
          name: 'skillEditor.bucketMissingTitle',
        }),
      ).toBeNull();
      expect(downloadSkill).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('opens the editor once the unit rights are Ready with the right', async () => {
    mockUnitRights.isEnabled = true;
    mockUnitRights.status = OrgUnitsStatus.Loading;
    mockUnitRights.canEdit.mockReturnValue(true);
    const { rerender } = render(<SkillEditor />);
    expect(screen.queryByDisplayValue('docs-helper')).toBeNull();

    mockUnitRights.status = OrgUnitsStatus.Ready;
    rerender(<SkillEditor />);

    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();
  });

  it.each([
    OrgUnitsStatus.Ready,
    OrgUnitsStatus.Error,
    OrgUnitsStatus.Disabled,
  ])(
    'keeps today’s refusal when the unit rights end %s without the right',
    (status) => {
      mockUnitRights.isEnabled = true;
      mockUnitRights.status = status;

      render(<SkillEditor />);

      expect(
        screen.getByRole('region', { name: 'skillEditor.bucketMissingTitle' }),
      ).toBeTruthy();
      expect(downloadSkill).not.toHaveBeenCalled();
    },
  );

  it('offers no editor, hence no Save, with the feature on but no write right', () => {
    mockUnitRights.isEnabled = true;
    mockUnitRights.status = OrgUnitsStatus.Ready;
    mockUnitRights.canEdit.mockReturnValue(false);

    render(<SkillEditor />);

    expect(
      screen.getByRole('region', { name: 'skillEditor.bucketMissingTitle' }),
    ).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: 'buttons.save' })).toEqual(
      [],
    );
    expect(downloadSkill).not.toHaveBeenCalled();
  });

  it('asks the rights for the skill url as a skill and refreshes them when the editor opens', async () => {
    allowEdit();

    render(<SkillEditor />);
    await screen.findByDisplayValue('docs-helper');

    expect(mockUnitRights.canEdit).toHaveBeenCalledWith(
      PUBLIC_ID,
      CatalogEntityType.Skill,
    );
    expect(mockUnitRights.refresh).toHaveBeenCalled();
  });

  /* The page is memoized, so a typed character is what makes it read the rights again. */
  it('refuses Save with the generic save error and writes nothing once the right is lost after the form opened', async () => {
    allowEdit();
    render(<SkillEditor />);
    const description = await screen.findByDisplayValue('Explains docs');
    mockUnitRights.canEdit.mockReturnValue(false);
    await user.type(description, '!');
    expect(
      screen.queryByRole('region', { name: 'skillEditor.bucketMissingTitle' }),
    ).toBeNull();

    await user.click(getSaveButton());

    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        message: 'skillEditor.error.save',
      }),
    );
    expect(updateSkill).not.toHaveBeenCalled();
  });

  it('does not refresh the unit rights for a skill outside the public bucket', async () => {
    mockSearchParams = new URLSearchParams({ id: 'team-a/docs-helper' });
    render(<SkillEditor />);
    await screen.findByDisplayValue('docs-helper');

    expect(mockUnitRights.refresh).not.toHaveBeenCalled();
  });

  it('overwrites the skill at its public bucket and path with the loaded ETag and opens no panel', async () => {
    allowEdit();
    render(<SkillEditor />);
    await waitFor(() =>
      expect(downloadSkill).toHaveBeenCalledWith(
        'public',
        'Delivery/Teams/docs-helper',
      ),
    );
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    await user.click(getSaveButton());

    await waitFor(() =>
      expect(updateSkill).toHaveBeenCalledWith(
        'public',
        'Delivery/Teams/docs-helper',
        expect.any(String),
        [],
        [],
        '"etag-1"',
      ),
    );
    expect(screen.queryByRole('dialog', { name: 'Save panel' })).toBeNull();
    expect(createSkill).not.toHaveBeenCalled();
  });

  it('refetches the list, reports an edit and leaves for the catalog after saving', async () => {
    allowEdit();
    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    await user.click(getSaveButton());

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/catalog'));
    expect(refetchSkills).toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'success',
        title: 'entityNotifications.skill.editedTitle',
      }),
    );
  });

  it('renders the Name field read-only', async () => {
    allowEdit();
    render(<SkillEditor />);

    await waitFor(() =>
      expect(
        (screen.getByDisplayValue('docs-helper') as HTMLInputElement).disabled,
      ).toBe(true),
    );
  });

  it('shows the stale-edit conflict for a 412 and keeps the page', async () => {
    allowEdit();
    vi.mocked(updateSkill).mockRejectedValue({
      response: { status: 412, json: () => Promise.resolve({}) },
    });
    render(<SkillEditor />);
    expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

    await user.click(getSaveButton());

    expect(
      await screen.findByRole('button', {
        name: 'skillEditor.reloadLatestLabel',
      }),
    ).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it.each([403, 409])(
    'shows the generic save error for a %s and nothing on the read-only Name field',
    async (status) => {
      allowEdit();
      vi.mocked(updateSkill).mockRejectedValue({
        response: { status, json: () => Promise.resolve({}) },
      });
      render(<SkillEditor />);
      expect(await screen.findByDisplayValue('docs-helper')).toBeTruthy();

      await user.click(getSaveButton());

      await waitFor(() =>
        expect(alertText()).toContain('skillEditor.error.save'),
      );
      expect(alertText()).not.toContain('skillEditor.error.nameConflict');
      expect(mockNavigate).not.toHaveBeenCalled();
    },
  );
});
