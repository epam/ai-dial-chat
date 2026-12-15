import { describe, expect, it } from 'vitest';
import { isSameAsParentFolderName } from '../path';

describe('isSameAsParentFolderName', () => {
  it('matches equal names', () => {
    expect(isSameAsParentFolderName('reports', 'reports')).toBe(true);
  });

  it('ignores case', () => {
    expect(isSameAsParentFolderName('Reports', 'reports')).toBe(true);
    expect(isSameAsParentFolderName('reports', 'REPORTS')).toBe(true);
  });

  it('ignores surrounding spaces on the name', () => {
    expect(isSameAsParentFolderName('  reports ', 'reports')).toBe(true);
  });

  it('does not match different names', () => {
    expect(isSameAsParentFolderName('reports-2026', 'reports')).toBe(false);
    expect(isSameAsParentFolderName('archive', 'reports')).toBe(false);
  });

  it('does not match an empty name against a named parent', () => {
    expect(isSameAsParentFolderName('', 'reports')).toBe(false);
    expect(isSameAsParentFolderName('   ', 'reports')).toBe(false);
  });

  it('never matches when there is no parent folder name', () => {
    expect(isSameAsParentFolderName('reports')).toBe(false);
    expect(isSameAsParentFolderName('reports', undefined)).toBe(false);
  });
});
