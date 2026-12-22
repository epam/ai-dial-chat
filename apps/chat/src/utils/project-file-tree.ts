import {
  DialFileNodeType,
  type DialFile,
} from '@epam/ai-dial-react-file-manager';

export const PROJECT_FILES_ROOT = 'project/';
export const PROJECT_CONTEXT_FOLDER = `${PROJECT_FILES_ROOT}context/`;
export const PROJECT_OUTPUTS_FOLDER = `${PROJECT_FILES_ROOT}outputs/`;

interface TreeFile {
  id?: string;
  name: string;
  contentType: string;
}

interface ProjectFilesTreeOptions {
  projectName: string;
  contextLabel: string;
  outputsLabel: string;
  contextFiles: readonly TreeFile[];
  outputs: readonly TreeFile[];
  query: string;
  isLoadingOutputs: boolean;
}

type TreeFolder = DialFile & { items: DialFile[] };

const createFolder = (
  path: string,
  name: string,
  parentPath?: string,
): TreeFolder => ({
  path,
  name,
  parentPath,
  folderId: path,
  nodeType: DialFileNodeType.FOLDER,
  items: [],
});

/** Groups project files for the file manager tree, preserving artifact identities. */
export const buildProjectFilesTree = ({
  projectName,
  contextLabel,
  outputsLabel,
  contextFiles,
  outputs,
  query,
  isLoadingOutputs,
}: ProjectFilesTreeOptions) => {
  const root = createFolder(PROJECT_FILES_ROOT, projectName);
  const context = createFolder(PROJECT_CONTEXT_FOLDER, contextLabel, root.path);
  const artifacts = createFolder(
    PROJECT_OUTPUTS_FOLDER,
    outputsLabel,
    root.path,
  );
  const folders = new Map<string, TreeFolder>([
    [root.path, root],
    [context.path, context],
    [artifacts.path, artifacts],
  ]);
  const search = query.toLowerCase();
  let matchCount = 0;

  const addFile = (file: TreeFile, parent: TreeFolder) => {
    if (!file.name.toLowerCase().includes(search)) return;
    const id = file.id ?? file.name;

    // Artifact identities can include folders. Context file names are flat.
    if (parent === artifacts) {
      for (const segment of id.split('/').slice(0, -1)) {
        const path = `${parent.path}${segment}/`;
        let folder = folders.get(path);
        if (!folder) {
          folder = createFolder(path, segment, parent.path);
          folders.set(path, folder);
          parent.items.push(folder);
        }
        parent = folder;
      }
    }

    parent.items.push({
      id,
      path: `${parent.path}${id.slice(id.lastIndexOf('/') + 1)}`,
      name: file.name,
      contentType: file.contentType,
      parentPath: parent.path,
      folderId: parent.path,
      nodeType: DialFileNodeType.ITEM,
    });
    matchCount += 1;
  };

  for (const file of contextFiles) addFile(file, context);
  for (const file of outputs) addFile(file, artifacts);
  if (!search || context.items.length > 0) root.items.push(context);
  if (!search || artifacts.items.length > 0 || isLoadingOutputs) {
    root.items.push(artifacts);
  }
  return {
    items: root.items.length > 0 ? [root] : [],
    folderPaths: new Set(folders.keys()),
    matchCount,
  };
};
