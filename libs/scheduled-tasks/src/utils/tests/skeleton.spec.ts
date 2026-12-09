import { SKELETON_BAR_WIDTHS } from '@epam/ai-dial-ui-kit';
import { describe, expect, it } from 'vitest';
import { getFieldValueLineWidth } from '../skeleton';

const [NARROW, MIDDLE, WIDE] = SKELETON_BAR_WIDTHS;

describe('getFieldValueLineWidth', () => {
  it('cycles one-line values by field', () => {
    expect(
      [0, 1, 2, 3].map((field) => getFieldValueLineWidth(field, 0, 1)),
    ).toEqual([NARROW, MIDDLE, WIDE, NARROW]);
  });

  it('narrows a paragraph from the widest bar, whatever the field', () => {
    for (const field of [0, 1, 2]) {
      expect(
        [0, 1, 2, 3].map((line) => getFieldValueLineWidth(field, line, 4)),
      ).toEqual([WIDE, MIDDLE, NARROW, WIDE]);
    }
  });
});
