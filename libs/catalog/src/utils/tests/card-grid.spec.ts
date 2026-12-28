import { describe, expect, it } from 'vitest';
import { getColumnCount, getColumnCountForMinWidth } from '../card-grid';

describe('getColumnCountForMinWidth', () => {
  it.each([
    { width: 0, columns: 1 },
    { width: 320, columns: 1 },
    { width: 739, columns: 1 },
    { width: 740, columns: 2 },
    { width: 1520, columns: 4 },
  ])(
    'fits $columns columns of 360 px, 20 px apart, in $width px',
    ({ width, columns }) => {
      expect(getColumnCountForMinWidth(width, 360, 20)).toBe(columns);
    },
  );
});

describe('getColumnCount', () => {
  it('fits 372 px cards when full width', () => {
    expect(getColumnCount(1520, true)).toBe(3);
    expect(getColumnCount(1536, true)).toBe(3);
    expect(getColumnCount(340, true)).toBe(1);
  });

  it('keeps the fixed breakpoints otherwise', () => {
    expect(getColumnCount(1116)).toBe(3);
    expect(getColumnCount(1300)).toBe(4);
    expect(getColumnCount(600)).toBe(1);
  });
});
