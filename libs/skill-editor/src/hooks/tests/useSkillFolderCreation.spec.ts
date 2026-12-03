import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SkillEditorFileActions } from '../../models/skill-editor-props';
import { SkillFileNodeKind } from '../../types/skill-file-node-kind';
import { SkillFilesPane } from '../../types/skill-files-pane';
import {
  type UseSkillFolderCreationOptions,
  useSkillFolderCreation,
} from '../useSkillFolderCreation';

const fileActions: SkillEditorFileActions = {
  validateBatch: vi.fn(async () => ({ results: [], batchErrors: [] })),
  commitBatch: vi.fn(async () => ({})),
  onRemoveNode: vi.fn(),
  onCreateFolder: vi.fn(),
};

const renderFolderCreation = (
  options?: Partial<UseSkillFolderCreationOptions>,
) =>
  renderHook(() =>
    useSkillFolderCreation({
      files: [{ path: 'docs', name: 'docs', kind: SkillFileNodeKind.Folder }],
      fileActions,
      labels: {},
      revealFolder: vi.fn(),
      handleSelectedPathChange: vi.fn(),
      ...options,
    }),
  );

describe('useSkillFolderCreation', () => {
  it('validates new folder names with English messages by default', () => {
    const { result } = renderFolderCreation();
    const { validateNewFolder } = result.current.draftFolder;

    expect(validateNewFolder('', '')).toBe('Enter a folder name');
    expect(validateNewFolder('a/b', '')).toBe(
      "Folder name can't contain / or \\, or be . or ..",
    );
    expect(validateNewFolder('docs', '')).toBe(
      'An item with this name already exists here',
    );
  });

  it('takes message overrides from the labels', () => {
    const { result } = renderFolderCreation({
      labels: {
        folderNameRequiredError: 'Required',
        folderNameInvalidError: 'Invalid',
        folderNameDuplicateError: 'Duplicate',
      },
    });
    const { validateNewFolder } = result.current.draftFolder;

    expect(validateNewFolder('', '')).toBe('Required');
    expect(validateNewFolder('..', '')).toBe('Invalid');
    expect(validateNewFolder('docs', '')).toBe('Duplicate');
  });

  it('starts an inline draft for a desktop click and opens no dialog', () => {
    const { result } = renderFolderCreation();

    act(() =>
      result.current.handleCreateFolderClick('', SkillFilesPane.Desktop),
    );

    expect(result.current.draftFolder.draftPane).toBe(SkillFilesPane.Desktop);
    expect(result.current.draftFolder.draftNode).toBeDefined();
    expect(result.current.createFolderParentPath).toBeNull();
  });

  it('opens the dialog for the parent on a mobile click and starts no draft', () => {
    const { result } = renderFolderCreation();

    act(() =>
      result.current.handleCreateFolderClick('docs', SkillFilesPane.Mobile),
    );

    expect(result.current.createFolderParentPath).toBe('docs');
    expect(result.current.draftFolder.draftNode).toBeUndefined();

    act(() => result.current.setCreateFolderParentPath(null));
    expect(result.current.createFolderParentPath).toBeNull();
  });

  it('names the draft with the default folder name or its override', () => {
    const { result } = renderFolderCreation();
    act(() =>
      result.current.handleCreateFolderClick('', SkillFilesPane.Desktop),
    );
    expect(result.current.draftFolder.draftNode?.name).toBe('New folder');

    const { result: overridden } = renderFolderCreation({
      labels: { newFolderDefaultName: 'Nouveau dossier' },
    });
    act(() =>
      overridden.current.handleCreateFolderClick('', SkillFilesPane.Desktop),
    );
    expect(overridden.current.draftFolder.draftNode?.name).toBe(
      'Nouveau dossier',
    );
  });

  it('reveals the parent of a nested draft', () => {
    const revealFolder = vi.fn();
    const { result } = renderFolderCreation({ revealFolder });

    act(() =>
      result.current.handleCreateFolderClick('docs', SkillFilesPane.Desktop),
    );

    expect(revealFolder).toHaveBeenCalledWith('docs');
  });
});
