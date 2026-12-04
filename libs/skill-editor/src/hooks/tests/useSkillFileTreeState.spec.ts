import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SkillFileNodeKind } from '../../types/skill-file-node-kind';
import {
  type UseSkillFileTreeStateOptions,
  useSkillFileTreeState,
} from '../useSkillFileTreeState';

const renderTreeState = (options?: Partial<UseSkillFileTreeStateOptions>) =>
  renderHook(
    (props: UseSkillFileTreeStateOptions) => useSkillFileTreeState(props),
    {
      initialProps: {
        selectedPath: undefined,
        onSelectedPathChange: vi.fn(),
        expandedPaths: undefined,
        onExpandedPathsChange: vi.fn(),
        ...options,
      },
    },
  );

describe('useSkillFileTreeState', () => {
  it('selects SKILL.md and expands nothing by default', () => {
    const { result } = renderTreeState();

    expect(result.current.selectedPath).toBe('SKILL.md');
    expect([...result.current.expandedPathsSet]).toEqual([]);
  });

  it('updates an uncontrolled selection and expansion and reports both', () => {
    const onSelectedPathChange = vi.fn();
    const onExpandedPathsChange = vi.fn();
    const { result } = renderTreeState({
      onSelectedPathChange,
      onExpandedPathsChange,
    });

    act(() => result.current.handleSelectedPathChange('notes.md'));
    act(() => result.current.handleExpandedPathsChange(new Set(['docs'])));

    expect(result.current.selectedPath).toBe('notes.md');
    expect([...result.current.expandedPathsSet]).toEqual(['docs']);
    expect(onSelectedPathChange).toHaveBeenCalledWith('notes.md');
    expect(onExpandedPathsChange).toHaveBeenCalledWith(['docs']);
  });

  it('keeps controlled values over internal changes', () => {
    const onSelectedPathChange = vi.fn();
    const { result } = renderTreeState({
      selectedPath: 'SKILL.md',
      expandedPaths: ['docs'],
      onSelectedPathChange,
    });

    act(() => result.current.handleSelectedPathChange('notes.md'));
    act(() => result.current.handleExpandedPathsChange(new Set()));

    expect(onSelectedPathChange).toHaveBeenCalledWith('notes.md');
    expect(result.current.selectedPath).toBe('SKILL.md');
    expect([...result.current.expandedPathsSet]).toEqual(['docs']);
  });

  it('reveals a collapsed folder and does nothing for an expanded one', () => {
    const onExpandedPathsChange = vi.fn();
    const { result } = renderTreeState({
      expandedPaths: ['docs'],
      onExpandedPathsChange,
    });

    act(() => result.current.revealFolder('docs'));
    expect(onExpandedPathsChange).not.toHaveBeenCalled();

    act(() => result.current.revealFolder('agents'));
    expect(onExpandedPathsChange).toHaveBeenCalledWith(['docs', 'agents']);
  });

  it('selects SKILL.md for the root entry of the folder preview', () => {
    const onSelectedPathChange = vi.fn();
    const onExpandedPathsChange = vi.fn();
    const { result } = renderTreeState({
      selectedPath: 'docs',
      onSelectedPathChange,
      onExpandedPathsChange,
    });

    act(() =>
      result.current.handleOpenFromPreview('', SkillFileNodeKind.Folder),
    );

    expect(onSelectedPathChange).toHaveBeenCalledWith('SKILL.md');
    expect(onExpandedPathsChange).not.toHaveBeenCalled();
  });

  it('expands only the collapsed ancestors and the folder itself when opening a nested folder', () => {
    const onExpandedPathsChange = vi.fn();
    const onSelectedPathChange = vi.fn();
    const { result } = renderTreeState({
      expandedPaths: ['agents'],
      onExpandedPathsChange,
      onSelectedPathChange,
    });

    act(() =>
      result.current.handleOpenFromPreview(
        'agents/reviewers/lint',
        SkillFileNodeKind.Folder,
      ),
    );

    expect(onExpandedPathsChange).toHaveBeenCalledOnce();
    expect(onExpandedPathsChange).toHaveBeenCalledWith([
      'agents',
      'agents/reviewers',
      'agents/reviewers/lint',
    ]);
    expect(onSelectedPathChange).toHaveBeenCalledWith('agents/reviewers/lint');
  });

  it('expands only the ancestors when opening a file', () => {
    const onExpandedPathsChange = vi.fn();
    const { result } = renderTreeState({ onExpandedPathsChange });

    act(() =>
      result.current.handleOpenFromPreview(
        'agents/planner.md',
        SkillFileNodeKind.File,
      ),
    );

    expect(onExpandedPathsChange).toHaveBeenCalledWith(['agents']);
    expect(result.current.selectedPath).toBe('agents/planner.md');
  });

  it('expands nothing when every ancestor is already expanded', () => {
    const onExpandedPathsChange = vi.fn();
    const { result } = renderTreeState({
      expandedPaths: ['agents'],
      onExpandedPathsChange,
    });

    act(() =>
      result.current.handleOpenFromPreview(
        'agents/planner.md',
        SkillFileNodeKind.File,
      ),
    );

    expect(onExpandedPathsChange).not.toHaveBeenCalled();
  });
});
