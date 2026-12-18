import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ConversationItem } from '../../models/panel-props';
import { useConversationSelection } from '../useConversationSelection';

const item = (id: string): ConversationItem => ({ id, title: `Chat ${id}` });

interface HookProps {
  conversations: ConversationItem[];
  isActive: boolean;
  isLoading?: boolean;
  initialSelectedIds?: string[];
}

const initialProps: HookProps = {
  conversations: [item('a'), item('b'), item('c')],
  isActive: true,
};

const setup = (props = initialProps) =>
  renderHook((hookProps) => useConversationSelection(hookProps), {
    initialProps: props,
  });

describe('useConversationSelection', () => {
  it('starts with an empty selection', () => {
    const { result } = setup();

    expect(result.current.selectedIds.size).toBe(0);
    expect(result.current.selectedItems).toEqual([]);
  });

  it('toggles a conversation on and off', () => {
    const { result } = setup();

    act(() => result.current.toggle('b'));
    expect(result.current.selectedItems.map(({ id }) => id)).toEqual(['b']);

    act(() => result.current.toggle('b'));
    expect(result.current.selectedItems).toEqual([]);
  });

  it('returns the selected items in list order regardless of pick order', () => {
    const { result } = setup();

    act(() => result.current.toggle('c'));
    act(() => result.current.toggle('a'));

    expect(result.current.selectedItems.map(({ id }) => id)).toEqual([
      'a',
      'c',
    ]);
  });

  it('selects many and deselects many without touching other ids', () => {
    const { result } = setup();

    act(() => result.current.selectMany(['a', 'b', 'c']));
    expect(result.current.selectedIds.size).toBe(3);

    act(() => result.current.deselectMany(['a', 'b']));
    expect([...result.current.selectedIds]).toEqual(['c']);
  });

  it('keeps the same set while nothing changes', () => {
    const { result } = setup();
    act(() => result.current.selectMany(['a']));
    const before = result.current.selectedIds;

    act(() => result.current.selectMany(['a']));
    act(() => result.current.deselectMany(['b']));

    expect(result.current.selectedIds).toBe(before);
  });

  it('clears the selection when the mode turns off and starts empty when it turns on again', () => {
    const { result, rerender } = setup();
    act(() => result.current.selectMany(['a', 'b']));

    rerender({ ...initialProps, isActive: false });
    expect(result.current.selectedIds.size).toBe(0);

    rerender({ ...initialProps, isActive: true });
    expect(result.current.selectedIds.size).toBe(0);
  });

  it('drops an id that is no longer in the conversations', () => {
    const { result, rerender } = setup();
    act(() => result.current.selectMany(['a', 'b', 'c']));

    rerender({ ...initialProps, conversations: [item('a'), item('c')] });

    expect(result.current.selectedItems.map(({ id }) => id)).toEqual([
      'a',
      'c',
    ]);
    expect(result.current.selectedIds.has('b')).toBe(false);
  });

  it('keeps the picks of rows that leave the list while it is loading and shows them again when they return', () => {
    const { result, rerender } = setup();
    act(() => result.current.selectMany(['a', 'b']));

    rerender({ ...initialProps, conversations: [], isLoading: true });
    expect(result.current.selectedItems).toEqual([]);
    expect(result.current.selectedIds.size).toBe(2);

    rerender({ ...initialProps, isLoading: false });
    expect(result.current.selectedItems.map(({ id }) => id)).toEqual([
      'a',
      'b',
    ]);
  });

  it('prunes the ids that are still missing once loading ends', () => {
    const { result, rerender } = setup();
    act(() => result.current.selectMany(['a', 'b']));

    rerender({
      ...initialProps,
      conversations: [item('a')],
      isLoading: true,
    });
    rerender({
      ...initialProps,
      conversations: [item('a')],
      isLoading: false,
    });

    expect([...result.current.selectedIds]).toEqual(['a']);
  });

  it('keeps the set identity when the conversations change without removing a selected id', () => {
    const { result, rerender } = setup();
    act(() => result.current.selectMany(['a']));
    const before = result.current.selectedIds;

    rerender({ ...initialProps, conversations: [item('a'), item('z')] });

    expect(result.current.selectedIds).toBe(before);
  });

  describe('initialSelectedIds', () => {
    const inactive: HookProps = { ...initialProps, isActive: false };

    it('seeds the selection when the mode turns on', () => {
      const { result, rerender } = setup(inactive);

      rerender({ ...initialProps, initialSelectedIds: ['b'] });

      expect(result.current.selectedItems.map(({ id }) => id)).toEqual(['b']);
    });

    it('ignores a later change of the ids while the mode is on', () => {
      const { result, rerender } = setup(inactive);
      rerender({ ...initialProps, initialSelectedIds: ['b'] });
      act(() => result.current.toggle('b'));

      rerender({ ...initialProps, initialSelectedIds: ['b'] });
      rerender({ ...initialProps, initialSelectedIds: ['a'] });

      expect(result.current.selectedIds.size).toBe(0);
    });

    it('starts empty when the mode is entered again without ids', () => {
      const { result, rerender } = setup(inactive);
      rerender({ ...initialProps, initialSelectedIds: ['b'] });
      rerender(inactive);

      rerender(initialProps);

      expect(result.current.selectedIds.size).toBe(0);
    });

    it('drops an id that is not in the conversations', () => {
      const { result, rerender } = setup(inactive);

      rerender({ ...initialProps, initialSelectedIds: ['gone'] });

      expect(result.current.selectedIds.size).toBe(0);
    });

    it('selects the ids already on the first render after the mode turns on', () => {
      const seen: number[] = [];
      const { rerender } = renderHook(
        (hookProps: HookProps) => {
          const selection = useConversationSelection(hookProps);
          seen.push(selection.selectedIds.size);
          return selection;
        },
        { initialProps: inactive },
      );
      seen.length = 0;

      rerender({ ...initialProps, initialSelectedIds: ['b'] });

      expect(seen.at(-1)).toBe(1);
    });
  });
});
