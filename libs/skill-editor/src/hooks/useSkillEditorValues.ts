import { useEffect, useRef, useState } from 'react';
import type {
  SkillEditorProps,
  SkillEditorValues,
  SkillFileTreeNode,
  SkillFileUploadCandidate,
} from '../models/skill-editor-props';

/** Options accepted by `useSkillEditorValues`. */
export interface UseSkillEditorValuesOptions {
  /** Seed values; a new object identity reseeds the fields and the dirty baseline. */
  initialValues: SkillEditorProps['initialValues'];
  /** The editor's current supporting files and folders. */
  files: SkillFileTreeNode[];
  /** Called with the full values object after every field edit, never on a reseed. */
  onValuesChange: SkillEditorProps['onValuesChange'];
  /** Called when the editor's dirty state changes. */
  onDirtyChange: SkillEditorProps['onDirtyChange'];
}

/** Return value of `useSkillEditorValues`. */
export interface UseSkillEditorValuesResult {
  /** The current field values. */
  values: SkillEditorValues;
  /** Merges `patch` onto the latest values and reports the result through `onValuesChange`. */
  updateValues: (patch: Partial<SkillEditorValues>) => void;
  /** Records a committed upload; one that replaced an existing file's content marks the editor dirty until the next reseed. */
  handleUploadCommitted: (candidates: SkillFileUploadCandidate[]) => void;
}

/** `SkillEditor`'s field values, their reseeding from `initialValues` and the dirty state reported to the host. */
export const useSkillEditorValues = ({
  initialValues,
  files,
  onValuesChange,
  onDirtyChange,
}: UseSkillEditorValuesOptions): UseSkillEditorValuesResult => {
  const [values, setValues] = useState<SkillEditorValues>({
    name: initialValues?.name ?? '',
    description: initialValues?.description ?? '',
    instructions: initialValues?.instructions ?? '',
  });
  const valuesRef = useRef(values);
  const updateValues = (patch: Partial<SkillEditorValues>) => {
    const next = { ...valuesRef.current, ...patch };
    valuesRef.current = next;
    setValues(next);
    onValuesChange?.(next);
  };
  const seededInitialValuesRef = useRef(initialValues);
  const isReseeding = seededInitialValuesRef.current !== initialValues;
  const seededFilesRef = useRef<SkillFileTreeNode[]>(files);
  /* A replaced file keeps its node, so `files` alone cannot show that its bytes changed since seeding. */
  const [hasReplacedFileContent, setHasReplacedFileContent] = useState(false);
  useEffect(() => {
    seededInitialValuesRef.current = initialValues;
    const seeded = {
      name: initialValues?.name ?? '',
      description: initialValues?.description ?? '',
      instructions: initialValues?.instructions ?? '',
    };
    valuesRef.current = seeded;
    setValues(seeded);
    seededFilesRef.current = files;
    setHasReplacedFileContent(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-seeding is keyed on `initialValues` identity only, per this component's documented contract
  }, [initialValues]);

  const sortedFilesKey = (nodes: SkillFileTreeNode[]): string =>
    JSON.stringify([...nodes].sort((a, b) => a.path.localeCompare(b.path)));

  const isDirtyRef = useRef(false);
  useEffect(() => {
    if (isReseeding) return;
    const seededValues: SkillEditorValues = {
      name: initialValues?.name ?? '',
      description: initialValues?.description ?? '',
      instructions: initialValues?.instructions ?? '',
    };
    const isDirty =
      JSON.stringify(values) !== JSON.stringify(seededValues) ||
      sortedFilesKey(files) !== sortedFilesKey(seededFilesRef.current) ||
      hasReplacedFileContent;
    if (isDirty !== isDirtyRef.current) {
      isDirtyRef.current = isDirty;
      onDirtyChange?.(isDirty);
    }
  }, [
    values,
    files,
    initialValues,
    isReseeding,
    hasReplacedFileContent,
    onDirtyChange,
  ]);

  /* Only the reseed clears the flag, so nothing outside this hook can report a replaced file as clean. */
  const handleUploadCommitted = (candidates: SkillFileUploadCandidate[]) => {
    if (candidates.some((candidate) => candidate.replacesExisting)) {
      setHasReplacedFileContent(true);
    }
  };

  return { values, updateValues, handleUploadCommitted };
};
