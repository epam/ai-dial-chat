import {
  CatalogCreationType,
  type SkillImportResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EntityNotificationsI18nKeys,
  SkillArchiveImportI18nKeys,
} from '../../../constants/translation-keys';
import { useNotification } from '../../../context/NotificationContext';
import { useSkills } from '../../../context/SkillsContext';
import {
  resetCatalogCreationState,
  setCatalogCreationState,
} from '../../../context/tests/catalog-creation-state';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import * as skillsApi from '../../../server-api/skills.api';
import { UserConfigStatus } from '../../../types/user-config-status';
import {
  SkillArchiveImportStatus,
  useSkillArchiveImport,
} from '../useSkillArchiveImport';

vi.mock('../../../server-api/skills.api');
vi.mock('../../../context/NotificationContext');
vi.mock('../../../context/SkillsContext');
vi.mock('../../../context/AppConfigContext', async () => {
  const { useCatalogCreationState } =
    await import('../../../context/tests/catalog-creation-state');
  return {
    useAppConfig: () => ({
      status: 'ready',
      config: {},
      ...useCatalogCreationState(),
    }),
  };
});

const mockShowNotification = vi.fn();
const mockRefetchSkills = vi.fn().mockResolvedValue(undefined);
const mockImportSkillArchive = vi.mocked(skillsApi.importSkillArchive);

const IMPORT_RESPONSE: SkillImportResponseDto = {
  name: 'docs-helper',
  path: 'docs-helper',
  url: 'skills/my-bucket/docs-helper',
  etag: '"abc123"',
};

describe('useSkillArchiveImport (host adapter)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCatalogCreationState();
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(mockShowNotification),
    );
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      sharedWithMe: [],
      isLoading: false,
      error: null,
      refetchSkills: mockRefetchSkills,
      mergeSharedSkill: vi.fn(),
    });
  });

  it('starts idle with the dialog closed and no status message', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    expect(result.current.isDialogOpen).toBe(false);
    expect(result.current.status).toBe(SkillArchiveImportStatus.Idle);
    expect(result.current.statusMessage).toBeUndefined();
    expect(result.current.selectionError).toBeUndefined();
  });

  it('opens the dialog instead of uploading anything', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.openDialog();
    });

    expect(result.current.isDialogOpen).toBe(true);
    expect(mockImportSkillArchive).not.toHaveBeenCalled();
  });

  it('closes the dialog and clears the rejection message', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.openDialog();
    });
    act(() => {
      result.current.handleFilesRejected();
    });
    act(() => {
      result.current.closeDialog();
    });

    expect(result.current.isDialogOpen).toBe(false);
    expect(result.current.selectionError).toBeUndefined();
  });

  it('uploads the selected file, notifies success, and refetches skills', async () => {
    mockImportSkillArchive.mockResolvedValue(IMPORT_RESPONSE);
    const { result } = renderHook(() => useSkillArchiveImport());
    const file = new File(['zip bytes'], 'skill.zip');

    await act(async () => {
      result.current.handleFilesSelected([file]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockImportSkillArchive).toHaveBeenCalledWith(
      file,
      expect.any(AbortSignal),
    );
    expect(mockRefetchSkills).toHaveBeenCalledOnce();
    expect(mockShowNotification).toHaveBeenCalledWith({
      variant: NotificationVariant.Success,
      title: EntityNotificationsI18nKeys.SkillCreatedTitle,
      message: EntityNotificationsI18nKeys.SkillCreated,
    });
    expect(result.current.status).toBe(SkillArchiveImportStatus.Success);
  });

  it('keeps the dialog open while uploading and closes it once the import succeeds', async () => {
    let resolveImport: (value: SkillImportResponseDto) => void = () =>
      undefined;
    mockImportSkillArchive.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveImport = resolve;
        }),
    );
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.openDialog();
    });
    act(() => {
      result.current.handleFilesSelected([
        new File(['zip bytes'], 'skill.zip'),
      ]);
    });

    expect(result.current.isDialogOpen).toBe(true);
    expect(result.current.isUploading).toBe(true);

    await act(async () => {
      resolveImport(IMPORT_RESPONSE);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.isDialogOpen).toBe(false);
    expect(result.current.isUploading).toBe(false);
  });

  it('shows a mapped failure inline in the still-open dialog, without a toast or refetch', async () => {
    /*
     * Mirrors the shape of a generated-client `ResponseError`, which
     * `getApiErrorStatus` reads via `error.response.status`.
     */
    mockImportSkillArchive.mockRejectedValue({
      response: new Response(null, { status: 409 }),
    });
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.openDialog();
    });
    await act(async () => {
      result.current.handleFilesSelected([
        new File(['zip bytes'], 'skill.zip'),
      ]);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe(SkillArchiveImportStatus.Error);
    expect(result.current.isDialogOpen).toBe(true);
    expect(result.current.errorText).toBe(
      SkillArchiveImportI18nKeys.ErrorCollision,
    );
    expect(result.current.statusMessage).toBe(
      SkillArchiveImportI18nKeys.ErrorCollision,
    );
    expect(mockRefetchSkills).not.toHaveBeenCalled();
    expect(mockShowNotification).not.toHaveBeenCalled();
  });

  it('shows a 502 from an unreadable archive inline and lets the dialog be closed and reopened', async () => {
    mockImportSkillArchive.mockRejectedValue({
      response: new Response(null, { status: 502 }),
    });
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.openDialog();
    });
    await act(async () => {
      result.current.handleFilesSelected([new File(['text'], 'broken.zip')]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.errorText).toBe(
      SkillArchiveImportI18nKeys.ErrorServiceUnavailable,
    );

    act(() => {
      result.current.closeDialog();
    });
    act(() => {
      result.current.openDialog();
    });

    expect(result.current.isDialogOpen).toBe(true);
    expect(result.current.errorText).toBeUndefined();
  });

  it('includes a trace id on the error toast only for an unmapped/generic failure', async () => {
    mockImportSkillArchive.mockRejectedValue({
      response: {
        status: 401,
        /* No valid traceparent in the JSON body, so getApiErrorDetails falls back to the header. */
        json: () => Promise.resolve({}),
        headers: {
          get: (name: string) =>
            name === 'traceparent'
              ? '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'
              : null,
        },
      },
    });
    const { result } = renderHook(() => useSkillArchiveImport());

    await act(async () => {
      result.current.handleFilesSelected([
        new File(['zip bytes'], 'skill.zip'),
      ]);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.statusMessage).toBe(
      SkillArchiveImportI18nKeys.ErrorGeneric,
    );
    expect(result.current.errorText).toBe(
      SkillArchiveImportI18nKeys.ErrorGeneric,
    );
    expect(mockShowNotification).toHaveBeenCalledWith({
      variant: NotificationVariant.Error,
      title: SkillArchiveImportI18nKeys.ErrorTitle,
      message: SkillArchiveImportI18nKeys.ErrorGeneric,
      requestId: '0af7651916cd43dd8448eb211c80319c',
    });
  });

  it('aborts a hanging import when the dialog is closed, so it can be reopened right away', () => {
    mockImportSkillArchive.mockImplementation(
      () => new Promise(() => undefined),
    );
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.openDialog();
    });
    act(() => {
      result.current.handleFilesSelected([
        new File(['zip bytes'], 'skill.zip'),
      ]);
    });
    const signal = mockImportSkillArchive.mock.calls[0][1];

    act(() => {
      result.current.closeDialog();
    });
    act(() => {
      result.current.openDialog();
    });

    expect(signal?.aborted).toBe(true);
    expect(result.current.isDialogOpen).toBe(true);
    expect(result.current.isUploading).toBe(false);
  });

  it('does nothing when no file is selected', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.handleFilesSelected([]);
    });

    expect(mockImportSkillArchive).not.toHaveBeenCalled();
    expect(result.current.status).toBe(SkillArchiveImportStatus.Idle);
  });

  it('uploads a file named exactly SKILL.md', async () => {
    mockImportSkillArchive.mockResolvedValue(IMPORT_RESPONSE);
    const { result } = renderHook(() => useSkillArchiveImport());
    const file = new File(['---\nname: docs-helper\n---\n'], 'SKILL.md');

    await act(async () => {
      result.current.handleFilesSelected([file]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockImportSkillArchive).toHaveBeenCalledWith(
      file,
      expect.any(AbortSignal),
    );
    expect(result.current.status).toBe(SkillArchiveImportStatus.Success);
  });

  it('rejects a wrong-case Markdown filename inline, keeping the dialog open', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.openDialog();
    });
    act(() => {
      result.current.handleFilesSelected([new File(['content'], 'skill.md')]);
    });

    expect(mockImportSkillArchive).not.toHaveBeenCalled();
    expect(result.current.isDialogOpen).toBe(true);
    expect(result.current.status).toBe(SkillArchiveImportStatus.Error);
    expect(result.current.selectionError).toBe(
      SkillArchiveImportI18nKeys.ErrorUnsupportedFilename,
    );
    expect(result.current.statusMessage).toBe(
      SkillArchiveImportI18nKeys.ErrorUnsupportedFilename,
    );
    expect(mockShowNotification).not.toHaveBeenCalled();
  });

  it('rejects any other Markdown filename without calling the API', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.handleFilesSelected([new File(['content'], 'readme.md')]);
    });

    expect(mockImportSkillArchive).not.toHaveBeenCalled();
    expect(result.current.status).toBe(SkillArchiveImportStatus.Error);
    expect(result.current.selectionError).toBe(
      SkillArchiveImportI18nKeys.ErrorUnsupportedFilename,
    );
  });

  it('reports a drop the drop zone excluded by extension', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.handleFilesRejected();
    });

    expect(result.current.selectionError).toBe(
      SkillArchiveImportI18nKeys.ErrorUnsupportedFilename,
    );
  });

  it('clears a stale rejection message when the dialog is reopened', () => {
    const { result } = renderHook(() => useSkillArchiveImport());

    act(() => {
      result.current.handleFilesRejected();
    });
    act(() => {
      result.current.openDialog();
    });

    expect(result.current.selectionError).toBeUndefined();
  });

  describe('skill creation permission', () => {
    const denySkills = () =>
      setCatalogCreationState({
        allowedTypes: Object.values(CatalogCreationType).filter(
          (type) => type !== CatalogCreationType.Skill,
        ),
        restrictedSchemaIds: [],
      });
    const zip = () => new File(['zip bytes'], 'skill.zip');
    const manifest = () =>
      new File(['---\nname: docs-helper\n---\n'], 'SKILL.md');

    it.each([
      ['denied', denySkills],
      [
        'loading',
        () => setCatalogCreationState(null, UserConfigStatus.Loading),
      ],
      [
        'unavailable',
        () => setCatalogCreationState(null, UserConfigStatus.Error),
      ],
    ])('does not open the dialog while permission is %s', (_label, apply) => {
      apply();
      const { result } = renderHook(() => useSkillArchiveImport());

      act(() => {
        result.current.openDialog();
      });

      expect(result.current.isDialogOpen).toBe(false);
    });

    it.each([
      ['a ZIP archive', zip],
      ['a standalone SKILL.md', manifest],
    ])('never sends %s while skill creation is denied', (_label, makeFile) => {
      denySkills();
      const { result } = renderHook(() => useSkillArchiveImport());

      act(() => {
        result.current.handleFilesSelected([makeFile()]);
      });

      expect(mockImportSkillArchive).not.toHaveBeenCalled();
      expect(result.current.status).toBe(SkillArchiveImportStatus.Idle);
    });

    it('closes an idle dialog when permission is lost', () => {
      const { result } = renderHook(() => useSkillArchiveImport());
      act(() => {
        result.current.openDialog();
      });
      expect(result.current.isDialogOpen).toBe(true);

      act(() => denySkills());

      expect(result.current.isDialogOpen).toBe(false);
    });

    it('ignores a file chosen through a picker opened before permission was lost', () => {
      const { result } = renderHook(() => useSkillArchiveImport());
      act(() => {
        result.current.openDialog();
      });
      /* What the still-open native picker holds on to. */
      const staleHandleFilesSelected = result.current.handleFilesSelected;

      act(() => denySkills());
      act(() => {
        staleHandleFilesSelected([zip()]);
      });

      expect(mockImportSkillArchive).not.toHaveBeenCalled();
    });

    it('keeps an import already in flight when permission is lost', () => {
      mockImportSkillArchive.mockImplementation(
        () => new Promise(() => undefined),
      );
      const { result } = renderHook(() => useSkillArchiveImport());
      act(() => {
        result.current.openDialog();
      });
      act(() => {
        result.current.handleFilesSelected([zip()]);
      });
      const signal = mockImportSkillArchive.mock.calls[0][1];

      act(() => denySkills());

      expect(result.current.isDialogOpen).toBe(true);
      expect(result.current.isUploading).toBe(true);
      expect(signal?.aborted).toBe(false);
    });
  });
});
