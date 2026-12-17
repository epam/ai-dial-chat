import { describe, expect, it } from 'vitest';
import { createConversationDisplayItemCache } from '../conversation-draft-marks';

describe('createConversationDisplayItemCache', () => {
  it('reuses a cleared unread variant without confusing it with a draft mark', () => {
    const reuse = createConversationDisplayItemCache();
    const original = { id: 'a', title: 'A', isUnread: true };
    const cleared = { ...original, isUnread: false };
    const marked = { ...original, hasDraft: true };
    expect(reuse(original, cleared)).toBe(cleared);
    expect(reuse(original, { ...cleared })).toBe(cleared);
    expect(reuse(original, marked)).toBe(marked);
    expect(reuse(original, cleared)).toBe(cleared);
    expect(reuse(original, { ...cleared })).toBe(cleared);
  });

  it('preserves the original and reuses its marked variant across derivations', () => {
    const reuse = createConversationDisplayItemCache();
    const original = { id: 'a', title: 'A' };
    const marked = { ...original, hasDraft: true };
    expect(reuse(original, original)).toBe(original);
    expect(reuse(original, marked)).toBe(marked);
    expect(reuse(original, { ...marked })).toBe(marked);
    expect(reuse(original, original)).toBe(original);
    expect(reuse(original, { ...marked })).toBe(marked);
  });

  it('does not reuse a variant for another base item or another draft flag', () => {
    const reuse = createConversationDisplayItemCache();
    const original = { id: 'a', title: 'A', hasDraft: true };
    const cleared = { ...original, hasDraft: false };
    expect(reuse(original, cleared)).toBe(cleared);
    const changed = { ...original, title: 'New A' };
    const changedCleared = { ...changed, hasDraft: false };
    expect(reuse(changed, changedCleared)).toBe(changedCleared);
    const marked = { ...original };
    expect(reuse(original, marked)).toBe(marked);
  });
});
