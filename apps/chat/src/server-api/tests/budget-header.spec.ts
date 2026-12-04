import { afterEach, describe, expect, it } from 'vitest';
import { getSelectedBudget, setSelectedBudget } from '../budget-header';

describe('budget-header', () => {
  afterEach(() => setSelectedBudget(null));

  it('holds no pick initially', () => {
    expect(getSelectedBudget()).toBeNull();
  });

  it('returns the pick that was set, and null once cleared', () => {
    setSelectedBudget('PRJ/team-a');
    expect(getSelectedBudget()).toBe('PRJ/team-a');

    setSelectedBudget(null);
    expect(getSelectedBudget()).toBeNull();
  });
});
