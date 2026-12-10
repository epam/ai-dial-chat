import { SKELETON_BAR_WIDTHS } from '@epam/ai-dial-ui-kit';

const WIDEST_BAR_INDEX = SKELETON_BAR_WIDTHS.length - 1;

/**
 * Width of one value line in a field skeleton.
 *
 * A one-line value cycles the kit widths by field, so stacked fields vary. A
 * multi-line value is a paragraph: it starts at the widest bar and narrows
 * line by line, wrapping back to the widest.
 */
export const getFieldValueLineWidth = (
  fieldIndex: number,
  lineIndex: number,
  linesPerField: number,
): string =>
  linesPerField === 1
    ? SKELETON_BAR_WIDTHS[fieldIndex % SKELETON_BAR_WIDTHS.length]
    : SKELETON_BAR_WIDTHS[
        WIDEST_BAR_INDEX - (lineIndex % SKELETON_BAR_WIDTHS.length)
      ];
