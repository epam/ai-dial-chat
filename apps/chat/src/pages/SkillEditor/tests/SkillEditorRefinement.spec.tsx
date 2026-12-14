import { TextRefinementPurpose } from '@epam/ai-dial-chat-api-client';
import type { SkillEditorProps } from '@epam/ai-dial-skill-editor';
import { act, render, waitFor } from '@testing-library/react';
import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SkillEditor from '../SkillEditor';

let form: SkillEditorProps;
let available: boolean | undefined;
let search = new URLSearchParams();
const refine = vi.fn();
const generate = vi.fn();
const createSkillMock = vi.fn();
const updateSkillMock = vi.fn();
vi.mock('@epam/ai-dial-skill-editor', () => ({
  SkillEditor: (props: SkillEditorProps) => {
    form = props;
    return null;
  },
}));
vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAttachmentCanvas: () => ({ closeCanvas: vi.fn() }),
}));
vi.mock('../../../hooks/attachment/useSkillFilePreviewSync', () => ({
  useSkillFilePreviewSync: () => ({ state: {}, retry: vi.fn() }),
}));
vi.mock('../../../components/SkillFilePreview/SkillFilePreview', () => ({
  SkillFilePreview: () => null,
}));
vi.mock('react-router', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [search],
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
vi.mock('../../../context/AppConfigContext', async () => {
  const { useCatalogCreationState } =
    await import('../../../context/tests/catalog-creation-state');
  return {
    useAppConfig: () => ({
      status: 'ready',
      config: { aiTextRefinementAvailable: available },
      ...useCatalogCreationState(),
    }),
  };
});
vi.mock('../../../context/auth/UserContext', () => ({
  useUser: () => ({ user: { bucket: 'my-bucket' } }),
}));
vi.mock('../../../context/SkillsContext', () => ({
  useSkills: () => ({ refetchSkills: vi.fn() }),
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
vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => ({ showNotification: vi.fn() }),
}));
vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateDescription: (...args: unknown[]) => generate(...args),
}));
vi.mock('../../../server-api/text-refinement.api', () => ({
  refineText: (...args: unknown[]) => refine(...args),
}));
vi.mock('../../../server-api/skills.api', () => ({
  moveSkill: vi.fn(),
  createSkill: (...args: unknown[]) => createSkillMock(...args),
  updateSkill: (...args: unknown[]) => updateSkillMock(...args),
  downloadSkillFile: vi.fn(),
  listSkillFiles: vi.fn(),
  downloadSkill: async () => ({
    headers: new Headers({ etag: 'v1' }),
    arrayBuffer: async () =>
      new Uint8Array(
        zipSync({
          'SKILL.md': strToU8(
            '---\nname: skill\ndescription: Original\n---\nInstructions',
          ),
        }),
      ).buffer,
  }),
}));

describe('skill refinement host integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    available = true;
    search = new URLSearchParams();
    refine.mockResolvedValue('Refined');
    generate.mockResolvedValue('Generated');
  });
  it.each([false, true])(
    'maps both field purposes and translated labels in edit=%s',
    async (edit) => {
      if (edit) search = new URLSearchParams({ id: 'skill' });
      render(<SkillEditor />);
      await waitFor(() => expect(form.isLoading).toBe(false));
      const signal = new AbortController().signal;
      await act(async () => {
        await expect(
          form.onRefineDescription?.('Exact draft', signal),
        ).resolves.toBe('Refined');
        await expect(
          form.onRefineInstructions?.('```code```', signal),
        ).resolves.toBe('Refined');
      });
      expect(refine).toHaveBeenNthCalledWith(
        1,
        TextRefinementPurpose.SkillDescription,
        'Exact draft',
        signal,
      );
      expect(refine).toHaveBeenNthCalledWith(
        2,
        TextRefinementPurpose.SkillInstructions,
        '```code```',
        signal,
      );
      expect(form.labels?.refineWithAiLabel).toBe('textRefinement.action');
      expect(form.labels?.refineUndoLabel).toBe('textRefinement.undo');
      expect(form.labels?.refineRefiningLabel).toBe('textRefinement.refining');
      expect(form.labels?.refineRegenerateLabel).toBe('buttons.regenerate');
    },
  );
  it.each([false, undefined])(
    'omits callbacks for unavailable or older configuration: %s',
    async (capability) => {
      available = capability;
      render(<SkillEditor />);
      await waitFor(() => expect(form.isLoading).toBe(false));
      expect(form.onRefineDescription).toBeUndefined();
      expect(form.onRefineInstructions).toBeUndefined();
      expect(refine).not.toHaveBeenCalled();
    },
  );

  describe('description generation', () => {
    const signal = () => new AbortController().signal;
    const loadForm = async (edit = false) => {
      if (edit) search = new URLSearchParams({ id: 'skill' });
      render(<SkillEditor />);
      await waitFor(() => expect(form.isLoading).toBe(false));
    };

    it.each([false, true])(
      'turns generation on and passes the translated generate labels in edit=%s',
      async (edit) => {
        await loadForm(edit);

        expect(form.onGenerateDescription).toBeTypeOf('function');
        expect(form.labels?.generateWithAiLabel).toBe(
          'textRefinement.generateAction',
        );
        expect(form.labels?.generateGeneratingLabel).toBe(
          'textRefinement.generating',
        );
        expect(form.labels?.generateErrorLabel).toBe(
          'textRefinement.generateError',
        );
        expect(form.labels?.generatePendingAriaLabel).toBe(
          'textRefinement.generatePending',
        );
        expect(form.labels?.generateSuccessAriaLabel).toBe(
          'textRefinement.generateSuccess',
        );
      },
    );

    it('generates from the Name the form passes, with no tags, in the UI language', async () => {
      await loadForm();
      const abort = signal();

      await act(async () => {
        await expect(
          form.onGenerateDescription?.(
            { name: 'Typed skill', topics: [] },
            abort,
          ),
        ).resolves.toBe('Generated');
      });

      expect(generate).toHaveBeenCalledWith(
        'skill',
        'Typed skill',
        [],
        'en',
        abort,
      );
      expect(refine).not.toHaveBeenCalled();
    });

    it('refines text with the existing skill-description purpose', async () => {
      await loadForm();
      const abort = signal();

      await act(async () => {
        await form.onRefineDescription?.('Exact draft', abort);
      });

      expect(refine).toHaveBeenCalledWith(
        TextRefinementPurpose.SkillDescription,
        'Exact draft',
        abort,
      );
      expect(generate).not.toHaveBeenCalled();
    });

    it('leaves Instructions refinement on the existing purpose', async () => {
      await loadForm();

      await act(async () => {
        await form.onRefineInstructions?.('', signal());
      });

      expect(refine).toHaveBeenCalledWith(
        TextRefinementPurpose.SkillInstructions,
        '',
        expect.any(AbortSignal),
      );
      expect(generate).not.toHaveBeenCalled();
    });

    it('offers no generation while AI text refinement is unavailable', async () => {
      available = false;
      await loadForm();

      expect(form.onGenerateDescription).toBeUndefined();
      expect(form.onRefineDescription).toBeUndefined();
    });

    it('has no icon action and saves nothing by generating', async () => {
      await loadForm();

      await act(async () => {
        await form.onGenerateDescription?.(
          { name: 'skill', topics: [] },
          signal(),
        );
      });

      expect('avatarGeneration' in form).toBe(false);
      expect(createSkillMock).not.toHaveBeenCalled();
      expect(updateSkillMock).not.toHaveBeenCalled();
    });

    it('works the same in a right-to-left page', async () => {
      document.documentElement.dir = 'rtl';
      try {
        await loadForm();

        await act(async () => {
          await form.onGenerateDescription?.(
            { name: 'مهارة', topics: [] },
            signal(),
          );
        });

        expect(generate.mock.calls[0][1]).toBe('مهارة');
      } finally {
        document.documentElement.removeAttribute('dir');
      }
    });
  });
});
