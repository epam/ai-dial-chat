/*
 * Plain values, not kit re-exports: this module is evaluated on import of the
 * lib barrel, where hosts and specs may replace `@epam/ai-dial-ui-kit` with a
 * partial mock. Bar widths come from the kit's `SKELETON_BAR_WIDTHS` at render
 * time.
 */

/** Number of paragraphs the PDF skeleton draws under its title. */
export const PDF_SKELETON_PARAGRAPH_COUNT = 2;

/** Number of full-width lines rendered before the last line of each skeleton paragraph. */
export const PDF_SKELETON_FULL_LINES_PER_PARAGRAPH = 4;

/** Number of lines the text skeleton draws for content whose length is not known yet. */
export const TEXT_SKELETON_LINE_COUNT = 8;
