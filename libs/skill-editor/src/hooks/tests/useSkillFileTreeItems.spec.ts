import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  SkillEditorFileActions,
  SkillFileTreeNode,
} from '../../models/skill-editor-props';
import { SkillFileNodeKind } from '../../types/skill-file-node-kind';
import {
  type UseSkillFileTreeItemsOptions,
  useSkillFileTreeItems,
} from '../useSkillFileTreeItems';

const buildFileActions = (): SkillEditorFileActions => ({
  validateBatch: vi.fn(async () => ({ results: [], batchErrors: [] })),
  commitBatch: vi.fn(async () => ({})),
  onRemoveNode: vi.fn(),
});

const docsFolder: SkillFileTreeNode = {
  path: 'docs',
  name: 'docs',
  kind: SkillFileNodeKind.Folder,
};
const docFile: SkillFileTreeNode = {
  path: 'doc',
  name: 'doc',
  kind: SkillFileNodeKind.File,
};
const nestedFile: SkillFileTreeNode = {
  path: 'agents/planner.md',
  name: 'planner.md',
  kind: SkillFileNodeKind.File,
};
const draftNode: SkillFileTreeNode = {
  path: '\\new-folder',
  name: 'New folder',
  kind: SkillFileNodeKind.Folder,
};

const renderTreeItems = (options?: Partial<UseSkillFileTreeItemsOptions>) =>
  renderHook(() =>
    useSkillFileTreeItems({
      files: [docFile, docsFolder],
      selectedPath: 'SKILL.md',
      draftNode: undefined,
      draftPath: undefined,
      fileActions: buildFileActions(),
      handleSelectedPathChange: vi.fn(),
      ...options,
    }),
  );

const asItem = (path: string): DialFile =>
  ({
    path,
    name: path,
    nodeType: DialFileNodeType.ITEM,
  }) as DialFile;

describe('useSkillFileTreeItems', () => {
  it('lists SKILL.md first', () => {
    const { result } = renderTreeItems();

    expect(result.current.treeItems[0].path).toBe('SKILL.md');
  });

  it('reuses treeItems without a draft and adds the draft otherwise', () => {
    const { result } = renderTreeItems();
    expect(result.current.treeItemsWithDraft).toBe(result.current.treeItems);

    const { result: withDraft } = renderTreeItems({
      draftNode,
      draftPath: draftNode.path,
    });
    expect(withDraft.current.treeItemsWithDraft).not.toBe(
      withDraft.current.treeItems,
    );
    expect(
      withDraft.current.treeItemsWithDraft.map((item) => item.path),
    ).toContain(draftNode.path);
    expect(withDraft.current.treeItems.map((item) => item.path)).not.toContain(
      draftNode.path,
    );
  });

  it('counts an implicit folder with only descendants as selected', () => {
    const { result } = renderTreeItems({
      files: [nestedFile],
      selectedPath: 'agents',
    });

    expect(result.current.selectedNode).toBeUndefined();
    expect(result.current.isFolderSelected).toBe(true);
    expect(result.current.selectedFolderEntries).toHaveLength(1);
  });

  it('does not count a stale path as a selected folder', () => {
    const { result } = renderTreeItems({ selectedPath: 'removed' });

    expect(result.current.isFolderSelected).toBe(false);
  });

  it('selects a clicked item and ignores a click on the draft row', () => {
    const handleSelectedPathChange = vi.fn();
    const { result } = renderTreeItems({
      draftNode,
      draftPath: draftNode.path,
      handleSelectedPathChange,
    });

    result.current.handleTreeItemClick(asItem(draftNode.path));
    expect(handleSelectedPathChange).not.toHaveBeenCalled();

    result.current.handleTreeItemClick(asItem('doc'));
    expect(handleSelectedPathChange).toHaveBeenCalledWith('doc');
  });

  it.each([
    ['the selected node', 'docs/a.md', 'docs/a.md'],
    ['an ancestor of the selection', 'docs/a.md', 'docs'],
  ])(
    'resets the selection to SKILL.md when removing %s',
    (_name, selectedPath, removedPath) => {
      const fileActions = buildFileActions();
      const handleSelectedPathChange = vi.fn();
      const { result } = renderTreeItems({
        selectedPath,
        fileActions,
        handleSelectedPathChange,
      });

      result.current.handleRemoveNode(removedPath);

      expect(fileActions.onRemoveNode).toHaveBeenCalledWith(removedPath);
      expect(handleSelectedPathChange).toHaveBeenCalledWith('SKILL.md');
    },
  );

  it('keeps the selection when removing a sibling whose name prefixes it', () => {
    const fileActions = buildFileActions();
    const handleSelectedPathChange = vi.fn();
    const { result } = renderTreeItems({
      selectedPath: 'docs',
      fileActions,
      handleSelectedPathChange,
    });

    result.current.handleRemoveNode('doc');

    expect(fileActions.onRemoveNode).toHaveBeenCalledWith('doc');
    expect(handleSelectedPathChange).not.toHaveBeenCalled();
  });
});
