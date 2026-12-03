import { describe, expect, it } from 'vitest';
import { getPackageTitle } from '../get-package-title';

describe('getPackageTitle', () => {
  it('returns the trimmed-non-blank display name', () => {
    expect(getPackageTitle({ budget: 'ORG/a', displayName: 'Personal' })).toBe(
      'Personal',
    );
  });

  it.each([undefined, '', '   '])(
    'falls back to the budget id for display name %j',
    (displayName) => {
      expect(getPackageTitle({ budget: 'ORG/a', displayName })).toBe('ORG/a');
    },
  );
});
