import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SkillEditorFileActions } from '../../models/skill-editor-props';
import { SkillFileNodeKind } from '../../types/skill-file-node-kind';
import { SkillFileUploadMode } from '../../types/skill-file-upload-mode';
import { SkillFilesPane } from '../../types/skill-files-pane';
import {
  type UseSkillFileMenusOptions,
  useSkillFileMenus,
} from '../useSkillFileMenus';

const buildFileActions = (
  overrides?: Partial<SkillEditorFileActions>,
): SkillEditorFileActions => ({
  validateBatch: vi.fn(async () => ({ results: [], batchErrors: [] })),
  commitBatch: vi.fn(async () => ({})),
  onRemoveNode: vi.fn(),
  ...overrides,
});

const fullFileActions = () =>
  buildFileActions({
    onCreateFolder: vi.fn(),
    extractArchive: vi.fn(async () => []),
    pickFromFileSystem: vi.fn(async () => undefined),
  });

const clickItem = (item: DropdownItem | undefined) =>
  item?.onClick?.({
    key: item.key,
    domEvent: new MouseEvent('click') as unknown as ReactMouseEvent,
  });

const docsFolder = {
  path: 'docs',
  name: 'docs',
  kind: SkillFileNodeKind.Folder,
};
const notesFile = {
  path: 'notes.md',
  name: 'notes.md',
  kind: SkillFileNodeKind.File,
};

const folderItem: DialFile = {
  path: 'docs',
  name: 'docs',
  nodeType: DialFileNodeType.FOLDER,
} as DialFile;
const fileItem = (path: string): DialFile =>
  ({ path, name: path, nodeType: DialFileNodeType.ITEM }) as DialFile;

const renderMenus = (options?: Partial<UseSkillFileMenusOptions>) =>
  renderHook(() =>
    useSkillFileMenus({
      files: [docsFolder, notesFile],
      selectedPath: 'SKILL.md',
      draftPath: undefined,
      fileActions: buildFileActions(),
      labels: {},
      menuIconClassName: 'menu-icon',
      menuIconCssVars: {},
      removeIconClassName: undefined,
      handleCreateFolderClick: vi.fn(),
      openUploadDialog: vi.fn(),
      handlePickFromFileSystem: vi.fn(async () => undefined),
      handleRemoveNode: vi.fn(),
      ...options,
    }),
  );

describe('useSkillFileMenus', () => {
  it('lists only the device upload without optional capabilities', () => {
    const { result } = renderMenus();

    expect(
      result.current.headerAddItems[SkillFilesPane.Desktop].map(
        (item) => item.label,
      ),
    ).toEqual(['Upload files from device']);
  });

  it('lists every capability in order with English defaults', () => {
    const { result } = renderMenus({ fileActions: fullFileActions() });

    expect(
      result.current.headerAddItems[SkillFilesPane.Mobile].map(
        (item) => item.label,
      ),
    ).toEqual([
      'Create folder',
      'Upload files from device',
      'Upload archive from device',
      'Open DIAL file system',
    ]);
  });

  it('takes label overrides', () => {
    const { result } = renderMenus({
      fileActions: fullFileActions(),
      labels: {
        createFolderLabel: 'New folder',
        uploadFilesLabel: 'Upload',
        uploadArchiveLabel: 'Archive',
        openFileSystemLabel: 'Browse',
      },
    });

    expect(
      result.current.headerAddItems[SkillFilesPane.Desktop].map(
        (item) => item.label,
      ),
    ).toEqual(['New folder', 'Upload', 'Archive', 'Browse']);
  });

  it('gives each Add icon the menu icon class and its CSS variable', () => {
    const { result } = renderMenus({
      menuIconCssVars: { '--se-menu-icon': '#123456' } as never,
    });
    const [upload] = result.current.headerAddItems[SkillFilesPane.Desktop];

    const { container } = render(<>{upload.icon}</>);

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- a decorative icon has no role or text; the class and CSS variable are the behaviour under test
    const icon = container.querySelector('svg');
    expect(icon?.getAttribute('class')).toContain('menu-icon');
    expect(icon?.style.getPropertyValue('--se-menu-icon')).toBe('#123456');
  });

  it('targets the selected folder from the header, or the root when a file is selected', () => {
    const openUploadDialog = vi.fn();
    const { result: inFolder } = renderMenus({
      selectedPath: 'docs',
      openUploadDialog,
    });
    clickItem(inFolder.current.headerAddItems[SkillFilesPane.Desktop][0]);
    expect(openUploadDialog).toHaveBeenLastCalledWith({
      mode: SkillFileUploadMode.Files,
      targetFolderPath: 'docs',
    });

    const { result: onFile } = renderMenus({
      selectedPath: 'notes.md',
      openUploadDialog,
    });
    clickItem(onFile.current.headerAddItems[SkillFilesPane.Desktop][0]);
    expect(openUploadDialog).toHaveBeenLastCalledWith({
      mode: SkillFileUploadMode.Files,
      targetFolderPath: '',
    });
  });

  it('passes the pane to Create folder', () => {
    const handleCreateFolderClick = vi.fn();
    const { result } = renderMenus({
      fileActions: fullFileActions(),
      handleCreateFolderClick,
    });

    clickItem(result.current.headerAddItems[SkillFilesPane.Mobile][0]);

    expect(handleCreateFolderClick).toHaveBeenCalledWith(
      '',
      SkillFilesPane.Mobile,
    );
  });

  it('lists a folder’s add entries, then a danger Delete that removes it', () => {
    const handleRemoveNode = vi.fn();
    const openUploadDialog = vi.fn();
    const { result } = renderMenus({
      fileActions: fullFileActions(),
      handleRemoveNode,
      openUploadDialog,
    });

    const items =
      result.current.getContextMenuItems[SkillFilesPane.Desktop](folderItem);

    expect(items.map((item) => item.label)).toEqual([
      'Create folder',
      'Upload files from device',
      'Upload archive from device',
      'Open DIAL file system',
      'Delete',
    ]);
    expect(items.at(-1)?.danger).toBe(true);
    expect(items.slice(0, -1).some((item) => item.danger)).toBe(false);

    clickItem(items[1]);
    expect(openUploadDialog).toHaveBeenCalledWith({
      mode: SkillFileUploadMode.Files,
      targetFolderPath: 'docs',
    });
    clickItem(items.at(-1));
    expect(handleRemoveNode).toHaveBeenCalledWith('docs');
  });

  it('gives a file, the draft and SKILL.md no context menu', () => {
    const { result } = renderMenus({ draftPath: 'docs' });
    const getItems = result.current.getContextMenuItems[SkillFilesPane.Mobile];

    expect(getItems(fileItem('notes.md'))).toEqual([]);
    expect(getItems(fileItem('SKILL.md'))).toEqual([]);
    expect(getItems(folderItem)).toEqual([]);
  });

  it('renders an inline Delete for a supporting file only', async () => {
    const handleRemoveNode = vi.fn();
    const { result } = renderMenus({
      handleRemoveNode,
      labels: { deleteLabel: 'Remove' },
    });
    const { renderItemActions } = result.current;

    expect(renderItemActions(folderItem)).toBeNull();
    expect(renderItemActions(fileItem('SKILL.md'))).toBeNull();

    render(<>{renderItemActions(fileItem('notes.md'))}</>);
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(handleRemoveNode).toHaveBeenCalledWith('notes.md');
  });
});
