import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type {
  SkillEditorValues,
  SkillFileTreeNode,
  SkillFileUploadCandidate,
} from '../../models/skill-editor-props';
import { SkillFileNodeKind } from '../../types/skill-file-node-kind';
import {
  type UseSkillEditorValuesOptions,
  useSkillEditorValues,
} from '../useSkillEditorValues';

const notes: SkillFileTreeNode = {
  path: 'notes.md',
  name: 'notes.md',
  kind: SkillFileNodeKind.File,
};

const committed = (replacesExisting: boolean) =>
  [{ replacesExisting }] as SkillFileUploadCandidate[];

const renderValues = (options?: Partial<UseSkillEditorValuesOptions>) => {
  const initialProps: UseSkillEditorValuesOptions = {
    initialValues: undefined,
    files: [],
    onValuesChange: vi.fn(),
    onDirtyChange: vi.fn(),
    ...options,
  };
  return {
    ...renderHook(
      (props: UseSkillEditorValuesOptions) => useSkillEditorValues(props),
      { initialProps },
    ),
    initialProps,
  };
};

describe('useSkillEditorValues', () => {
  it('seeds from initialValues with empty-string fallbacks', () => {
    const { result } = renderValues({ initialValues: { name: 'skill' } });

    expect(result.current.values).toEqual({
      name: 'skill',
      description: '',
      instructions: '',
    });
  });

  it('merges two patches made in one act and reports the full object', () => {
    const onValuesChange = vi.fn();
    const { result } = renderValues({
      initialValues: { name: 'skill' },
      onValuesChange,
    });

    act(() => {
      result.current.updateValues({ description: 'Says hi' });
      result.current.updateValues({ instructions: '# Body' });
    });

    const expected: SkillEditorValues = {
      name: 'skill',
      description: 'Says hi',
      instructions: '# Body',
    };
    expect(result.current.values).toEqual(expected);
    expect(onValuesChange).toHaveBeenLastCalledWith(expected);
  });

  it('reseeds on a new initialValues identity without reporting a value change', () => {
    const onValuesChange = vi.fn();
    const { result, rerender, initialProps } = renderValues({
      initialValues: { name: 'first' },
      onValuesChange,
    });
    act(() => result.current.updateValues({ name: 'edited' }));
    onValuesChange.mockClear();

    rerender({ ...initialProps, initialValues: { name: 'second' } });

    expect(result.current.values.name).toBe('second');
    expect(onValuesChange).not.toHaveBeenCalled();
  });

  it('keeps local edits when the same initialValues object is passed again', () => {
    const initialValues = { name: 'first' };
    const { result, rerender, initialProps } = renderValues({ initialValues });
    act(() => result.current.updateValues({ name: 'edited' }));

    rerender({ ...initialProps, initialValues });

    expect(result.current.values.name).toBe('edited');
  });

  it('reports dirty state on transitions only', () => {
    const onDirtyChange = vi.fn();
    const { result } = renderValues({
      initialValues: { name: 'skill' },
      onDirtyChange,
    });
    expect(onDirtyChange).not.toHaveBeenCalled();

    act(() => result.current.updateValues({ name: 'skill-a' }));
    act(() => result.current.updateValues({ name: 'skill-ab' }));
    expect(onDirtyChange).toHaveBeenCalledOnce();
    expect(onDirtyChange).toHaveBeenCalledWith(true);

    act(() => result.current.updateValues({ name: 'skill' }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    expect(onDirtyChange).toHaveBeenCalledTimes(2);
  });

  it('becomes dirty when files change', () => {
    const { rerender, initialProps } = renderValues();

    rerender({ ...initialProps, files: [notes] });

    expect(initialProps.onDirtyChange).toHaveBeenCalledWith(true);
  });

  it('becomes dirty only after an upload that replaced an existing file', () => {
    const { result, initialProps } = renderValues();

    act(() => result.current.handleUploadCommitted(committed(false)));
    expect(initialProps.onDirtyChange).not.toHaveBeenCalled();

    act(() => result.current.handleUploadCommitted(committed(true)));
    expect(initialProps.onDirtyChange).toHaveBeenCalledWith(true);
  });

  it('clears the file change and the replaced-file flag on a reseed and reports clean once', () => {
    const onDirtyChange = vi.fn();
    const { result, rerender, initialProps } = renderValues({ onDirtyChange });
    rerender({ ...initialProps, files: [notes] });
    act(() => result.current.handleUploadCommitted(committed(true)));
    onDirtyChange.mockClear();

    rerender({ ...initialProps, files: [notes], initialValues: {} });

    expect(onDirtyChange).toHaveBeenCalledOnce();
    expect(onDirtyChange).toHaveBeenCalledWith(false);
  });

  it('reports nothing on the reseed render itself', () => {
    const { rerender, initialProps } = renderValues({
      initialValues: { name: 'first' },
    });

    rerender({ ...initialProps, initialValues: { name: 'second' } });

    expect(initialProps.onDirtyChange).not.toHaveBeenCalled();
  });
});
