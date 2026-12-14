import { describe, expect, expectTypeOf, it } from 'vitest';
import { applyConversationDraftMarks } from '../conversation-draft-marks';

const options = {
  toPanelConversationId: (id: string) =>
    decodeURIComponent(id.replace(/^\/?conversations\//, '')),
};

describe('applyConversationDraftMarks', () => {
  it('widens a literal draft flag while preserving the other field types', () => {
    const items = [{ id: 'a', title: 'A', hasDraft: true } as const];
    const result = applyConversationDraftMarks(items, ['a'], {
      ...options,
      activeConversationId: 'a',
    });
    expectTypeOf(result[0].hasDraft).toEqualTypeOf<boolean>();
    expectTypeOf(result[0].id).toEqualTypeOf<'a'>();
    expect(result[0].hasDraft).toBe(false);
    expect(items[0].hasDraft).toBe(true);
  });

  it('marks only the matching item without mutating its input', () => {
    const items = [
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B' },
      { id: 'c', title: 'C' },
    ];
    const result = applyConversationDraftMarks(items, ['b'], options);
    expect(result[1]).toEqual({ id: 'b', title: 'B', hasDraft: true });
    expect(result[0]).toBe(items[0]);
    expect(result[2]).toBe(items[2]);
    expect(items[1]).not.toHaveProperty('hasDraft');
  });

  it('canonicalises draft ids but compares item ids as given', () => {
    const items = [{ id: 'bucket/a b' }, { id: 'conversations/bucket/a%20b' }];
    const result = applyConversationDraftMarks(
      items,
      ['conversations/bucket/a%20b'],
      options,
    );
    expect(result[0].hasDraft).toBe(true);
    expect(result[1]).toBe(items[1]);
  });

  it('exempts the active item and clears a stale flag', () => {
    const items = [{ id: 'a', hasDraft: true }, { id: 'b' }];
    const result = applyConversationDraftMarks(items, ['a'], {
      ...options,
      activeConversationId: 'a',
    });
    expect(result[0].hasDraft).not.toBe(true);
    expect(items[0].hasDraft).toBe(true);
    expect(result[1]).toBe(items[1]);
  });

  it('keeps the original array when no flags need changing', () => {
    const items = [
      { id: 'a', hasDraft: false },
      { id: 'b', hasDraft: true },
    ];
    expect(applyConversationDraftMarks(items, ['b'], options)).toBe(items);
    expect(applyConversationDraftMarks(items.slice(0, 1), [], options)[0]).toBe(
      items[0],
    );
    const empty: { id: string }[] = [];
    expect(applyConversationDraftMarks(empty, [], options)).toBe(empty);
  });

  it('clears a removed draft without changing other item identities', () => {
    const items = [
      { id: 'a', hasDraft: true },
      { id: 'b', hasDraft: true },
      { id: 'c' },
    ];
    const result = applyConversationDraftMarks(items, ['b'], options);
    expect(result[0].hasDraft).not.toBe(true);
    expect(result[1]).toBe(items[1]);
    expect(result[2]).toBe(items[2]);
  });
});
