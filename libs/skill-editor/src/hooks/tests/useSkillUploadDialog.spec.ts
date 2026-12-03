import { act, renderHook } from '@testing-library/react';
import type { DragEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type {
  SkillEditorFileActions,
  SkillFileUploadCandidate,
} from '../../models/skill-editor-props';
import { SkillFileNodeKind } from '../../types/skill-file-node-kind';
import { SkillFileUploadMode } from '../../types/skill-file-upload-mode';
import {
  type UseSkillUploadDialogOptions,
  useSkillUploadDialog,
} from '../useSkillUploadDialog';

const buildFileActions = (
  overrides?: Partial<SkillEditorFileActions>,
): SkillEditorFileActions => ({
  validateBatch: vi.fn(async () => ({ results: [], batchErrors: [] })),
  commitBatch: vi.fn(async () => ({})),
  onRemoveNode: vi.fn(),
  ...overrides,
});

const fileDrop = (files: File[]) =>
  ({
    dataTransfer: { types: ['Files'], files },
    preventDefault: vi.fn(),
  }) as unknown as DragEvent<HTMLElement>;

const candidates: SkillFileUploadCandidate[] = [];

const renderUploadDialog = (options?: Partial<UseSkillUploadDialogOptions>) =>
  renderHook(() =>
    useSkillUploadDialog({
      files: [],
      fileActions: buildFileActions(),
      revealFolder: vi.fn(),
      ...options,
    }),
  );

describe('useSkillUploadDialog', () => {
  it('starts closed with a root Files request', () => {
    const { result } = renderUploadDialog();

    expect(result.current.isUploadDialogOpen).toBe(false);
    expect(result.current.uploadRequest).toEqual({
      mode: SkillFileUploadMode.Files,
      targetFolderPath: '',
    });
  });

  it('stores the request and opens the dialog', () => {
    const { result } = renderUploadDialog();
    const request = {
      mode: SkillFileUploadMode.Archive,
      targetFolderPath: 'docs',
    };

    act(() => result.current.openUploadDialog(request));

    expect(result.current.isUploadDialogOpen).toBe(true);
    expect(result.current.uploadRequest).toEqual(request);
  });

  it('opens with the dropped files in Files mode at the root on a surface drop', () => {
    const { result } = renderUploadDialog();
    const file = new File(['a'], 'a.md');

    act(() => result.current.surfaceDropZoneHandlers.onDrop(fileDrop([file])));

    expect(result.current.isUploadDialogOpen).toBe(true);
    expect(result.current.uploadRequest).toEqual({
      mode: SkillFileUploadMode.Files,
      targetFolderPath: '',
      initialFiles: [file],
    });
  });

  it('ignores a surface drop while the dialog is open', () => {
    const { result } = renderUploadDialog();
    const request = {
      mode: SkillFileUploadMode.Archive,
      targetFolderPath: 'docs',
    };
    act(() => result.current.openUploadDialog(request));

    act(() =>
      result.current.surfaceDropZoneHandlers.onDrop(
        fileDrop([new File(['b'], 'b.md')]),
      ),
    );

    expect(result.current.uploadRequest).toEqual(request);
  });

  it('reveals a non-root target folder after a successful commit', async () => {
    const revealFolder = vi.fn();
    const { result } = renderUploadDialog({ revealFolder });
    act(() =>
      result.current.openUploadDialog({
        mode: SkillFileUploadMode.Files,
        targetFolderPath: 'docs',
      }),
    );

    await act(async () => {
      await result.current.uploadDialogFileActions.commitBatch(candidates);
    });

    expect(revealFolder).toHaveBeenCalledWith('docs');
  });

  it('reveals nothing for a root target or a failed commit', async () => {
    const revealFolder = vi.fn();
    const commitBatch = vi.fn(async () => ({ error: 'Upload failed' }));
    const { result } = renderUploadDialog({
      revealFolder,
      fileActions: buildFileActions({ commitBatch }),
    });

    await act(async () => {
      await result.current.uploadDialogFileActions.commitBatch(candidates);
    });
    act(() =>
      result.current.openUploadDialog({
        mode: SkillFileUploadMode.Files,
        targetFolderPath: 'docs',
      }),
    );
    let commitResult = {};
    await act(async () => {
      commitResult =
        await result.current.uploadDialogFileActions.commitBatch(candidates);
    });

    expect(revealFolder).not.toHaveBeenCalled();
    expect(commitResult).toEqual({ error: 'Upload failed' });
  });

  it('lists only file nodes as existing file paths', () => {
    const { result } = renderUploadDialog({
      files: [
        { path: 'docs', name: 'docs', kind: SkillFileNodeKind.Folder },
        { path: 'docs/a.md', name: 'a.md', kind: SkillFileNodeKind.File },
      ],
    });

    expect(result.current.existingFilePaths).toEqual(['docs/a.md']);
  });

  it('opens with the picked entries in the target folder', async () => {
    const entries = [{ path: 'notes.md', file: new File(['x'], 'notes.md') }];
    const pickFromFileSystem = vi.fn(async () => entries);
    const { result } = renderUploadDialog({
      fileActions: buildFileActions({ pickFromFileSystem }),
    });

    await act(async () => {
      await result.current.handlePickFromFileSystem('docs');
    });

    expect(result.current.isUploadDialogOpen).toBe(true);
    expect(result.current.uploadRequest).toEqual({
      mode: SkillFileUploadMode.Files,
      targetFolderPath: 'docs',
      initialEntries: entries,
    });
  });

  it.each([
    ['an empty pick', vi.fn(async () => [])],
    ['a cancelled pick', vi.fn(async () => undefined)],
    ['no picker', undefined],
  ])('stays closed on %s', async (_name, pickFromFileSystem) => {
    const { result } = renderUploadDialog({
      fileActions: buildFileActions({ pickFromFileSystem }),
    });

    await act(async () => {
      await result.current.handlePickFromFileSystem('docs');
    });

    expect(result.current.isUploadDialogOpen).toBe(false);
  });
});
