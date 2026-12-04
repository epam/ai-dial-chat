import { useCallback, useMemo, useState } from 'react';
import type { SkillEditorProps } from '../models/skill-editor-props';
import { SKILL_MANIFEST_PATH } from '../types/skill-editor-defaults';
import { SkillFileNodeKind } from '../types/skill-file-node-kind';
import { listAncestorPaths } from '../utils/file-tree';

/** Options accepted by `useSkillFileTreeState`. */
export interface UseSkillFileTreeStateOptions {
  /** Controlled selected path; when `undefined` the selection is internal. */
  selectedPath: SkillEditorProps['selectedPath'];
  /** Called with every selection change, controlled or not. */
  onSelectedPathChange: SkillEditorProps['onSelectedPathChange'];
  /** Controlled expanded folder paths; when `undefined` the expansion is internal. */
  expandedPaths: SkillEditorProps['expandedPaths'];
  /** Called with every expansion change, controlled or not. */
  onExpandedPathsChange: SkillEditorProps['onExpandedPathsChange'];
}

/** Return value of `useSkillFileTreeState`. */
export interface UseSkillFileTreeStateResult {
  /** The selected path: the controlled one, else the internal one (`SKILL.md` at first). */
  selectedPath: string;
  /** Selects `path` internally and reports it. */
  handleSelectedPathChange: (path: string) => void;
  /** The expanded folder paths as a set. */
  expandedPathsSet: Set<string>;
  /** Stores the expanded paths internally and reports them. */
  handleExpandedPathsChange: (next: Set<string>) => void;
  /** Expands the folder at `path` unless it is already expanded. */
  revealFolder: (path: string) => void;
  /** Opens a folder preview entry: expands its collapsed ancestors (and itself for a folder) and selects it; `''` selects `SKILL.md`. */
  handleOpenFromPreview: (path: string, kind: SkillFileNodeKind) => void;
}

/** Controlled-or-internal selection and expansion of the skill file tree. */
export const useSkillFileTreeState = ({
  selectedPath: controlledSelectedPath,
  onSelectedPathChange,
  expandedPaths: controlledExpandedPaths,
  onExpandedPathsChange,
}: UseSkillFileTreeStateOptions): UseSkillFileTreeStateResult => {
  const [internalSelectedPath, setInternalSelectedPath] =
    useState(SKILL_MANIFEST_PATH);
  const selectedPath = controlledSelectedPath ?? internalSelectedPath;
  const handleSelectedPathChange = useCallback(
    (path: string) => {
      setInternalSelectedPath(path);
      onSelectedPathChange?.(path);
    },
    [onSelectedPathChange],
  );

  const [internalExpandedPaths, setInternalExpandedPaths] = useState<string[]>(
    [],
  );
  const expandedPaths = controlledExpandedPaths ?? internalExpandedPaths;
  const expandedPathsSet = useMemo(
    () => new Set(expandedPaths),
    [expandedPaths],
  );
  const handleExpandedPathsChange = useCallback(
    (next: Set<string>) => {
      const nextArray = [...next];
      setInternalExpandedPaths(nextArray);
      onExpandedPathsChange?.(nextArray);
    },
    [onExpandedPathsChange],
  );

  const revealFolder = useCallback(
    (path: string) => {
      if (expandedPathsSet.has(path)) return;
      handleExpandedPathsChange(new Set([...expandedPathsSet, path]));
    },
    [expandedPathsSet, handleExpandedPathsChange],
  );

  const handleOpenFromPreview = useCallback(
    (path: string, kind: SkillFileNodeKind) => {
      if (path === '') {
        handleSelectedPathChange(SKILL_MANIFEST_PATH);
        return;
      }
      const toReveal = [
        ...listAncestorPaths(path),
        ...(kind === SkillFileNodeKind.Folder ? [path] : []),
      ].filter((folderPath) => !expandedPathsSet.has(folderPath));
      if (toReveal.length > 0) {
        handleExpandedPathsChange(new Set([...expandedPathsSet, ...toReveal]));
      }
      handleSelectedPathChange(path);
    },
    [expandedPathsSet, handleExpandedPathsChange, handleSelectedPathChange],
  );

  return {
    selectedPath,
    handleSelectedPathChange,
    expandedPathsSet,
    handleExpandedPathsChange,
    revealFolder,
    handleOpenFromPreview,
  };
};
