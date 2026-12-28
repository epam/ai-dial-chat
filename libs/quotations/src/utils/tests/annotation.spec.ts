import {
  type Annotation,
  type AnnotationSelector,
  type DocxRangeSelector,
  type ExcelRcRangeSelector,
  type Message,
  MessageRole,
  MIMEType,
  type PdfBBoxSelector,
  type PptxRangeSelector,
} from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  annotationHighlightId,
  annotationHighlightIds,
  annotationsToPdfHighlights,
  annotationToOfficeHighlightLocations,
  getAnnotationPdfPage,
  getCitationGroupPage,
  isDocxRangeSelector,
  isExcelRcRangeSelector,
  isPptxRangeSelector,
  resolveMessageAnnotations,
} from '../annotation';
import type { AnnotationGroup } from '../group-annotations-by-source';

const bbox = (overrides: Partial<PdfBBoxSelector> = {}): PdfBBoxSelector => ({
  type: 'pdf_bbox',
  page: 3,
  x1: 0,
  y1: 0,
  x2: 0,
  y2: 0,
  ...overrides,
});

/** A `pdf_region` selector using the `lt`/`wh` origin/size coordinate form. */
const pdfRegionLtWh = (
  overrides: {
    page?: number;
    lt?: unknown;
    wh?: unknown;
  } = {},
): AnnotationSelector =>
  ({
    type: 'pdf_region',
    page: overrides.page ?? 1,
    bbox: {
      lt: overrides.lt ?? [58.752, 383.328],
      wh: overrides.wh ?? [492.048, 29.304],
    },
  }) as AnnotationSelector;

/** A `pdf_region` selector using the legacy `left`/`top`/`width`/`height` coordinate form. */
const pdfRegionLegacy = (
  overrides: {
    page?: number;
    left?: unknown;
    top?: unknown;
    width?: unknown;
    height?: unknown;
  } = {},
): AnnotationSelector =>
  ({
    type: 'pdf_region',
    page: overrides.page ?? 1,
    bbox: {
      left: overrides.left ?? 58.752,
      top: overrides.top ?? 383.328,
      width: overrides.width ?? 492.048,
      height: overrides.height ?? 29.304,
    },
  }) as AnnotationSelector;

/*
 * `x2 = 58.752 + 492.048` is exact in IEEE 754 binary floating point, but
 * `y2 = 383.328 + 29.304` is not (it evaluates to `412.63199999999995`), so
 * this literal is the actual sum the reader computes, not the rounded
 * decimal — asserted with plain equality since both sides run the same
 * floating-point addition.
 */
const EXPECTED_BOX = {
  page: 1,
  x1: 58.752,
  y1: 383.328,
  x2: 550.8,
  y2: 383.328 + 29.304,
};

const makeAnnotation = (
  selector?: AnnotationSelector | AnnotationSelector[],
): Annotation => ({ body: { selector } });

describe('getAnnotationPdfPage', () => {
  it('skips malformed selectors and invalid pages before a valid PDF page', () => {
    const selector = [
      null,
      4,
      { type: 'pdf_bbox', page: 0 },
      bbox({ page: 7 }),
    ];
    expect(
      getAnnotationPdfPage(makeAnnotation(selector as AnnotationSelector[])),
    ).toBe(7);
  });
  it('returns the page from a single pdf_bbox selector', () => {
    expect(getAnnotationPdfPage(makeAnnotation(bbox({ page: 5 })))).toBe(5);
  });

  it('returns the page from an array of selectors where the pdf_bbox entry is not first', () => {
    const selector = [
      { type: 'text_character_range', start: 0, end: 1 },
      bbox({ page: 7 }),
    ];
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBe(7);
  });

  it('returns undefined when the selector array has no pdf_bbox entry', () => {
    const selector = [{ type: 'text_character_range', start: 0, end: 1 }];
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBeUndefined();
  });

  it('returns undefined when the annotation has no body.selector', () => {
    expect(getAnnotationPdfPage(makeAnnotation(undefined))).toBeUndefined();
  });

  it('returns undefined when page is missing', () => {
    const selector = { type: 'pdf_bbox', x1: 0, y1: 0, x2: 0, y2: 0 };
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBeUndefined();
  });

  it('returns undefined when page is 0', () => {
    expect(
      getAnnotationPdfPage(makeAnnotation(bbox({ page: 0 }))),
    ).toBeUndefined();
  });

  it('returns undefined when page is negative', () => {
    expect(
      getAnnotationPdfPage(makeAnnotation(bbox({ page: -1 }))),
    ).toBeUndefined();
  });

  it('returns undefined when page is not an integer', () => {
    expect(
      getAnnotationPdfPage(makeAnnotation(bbox({ page: 1.5 }))),
    ).toBeUndefined();
  });

  it('returns the page even when all bounding-box coordinates are zero', () => {
    const selector = bbox({ page: 5, x1: 0, y1: 0, x2: 0, y2: 0 });
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBe(5);
  });

  it('returns the page from a scalar pdf_region selector', () => {
    expect(
      getAnnotationPdfPage(makeAnnotation(pdfRegionLtWh({ page: 4 }))),
    ).toBe(4);
  });

  it('returns the page of the first pdf_region entry in a mixed array', () => {
    const selector = [
      { type: 'pdf_bbox', page: 2, x1: 0, y1: 0, x2: 10, y2: 10 },
      pdfRegionLtWh({ page: 5 }),
      { type: 'text_character_range', start: 0, end: 1 },
    ];
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBe(2);
  });

  it('falls back to the page of a pdf_region selector with non-finite geometry', () => {
    const selector = pdfRegionLtWh({ page: 3, wh: [NaN, 1] });
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBe(3);
  });

  it('returns the page of a page-only pdf_region selector without a bbox', () => {
    const selector = [{ type: 'pdf_region', page: 2 }] as AnnotationSelector[];
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBe(2);
    expect(
      annotationsToPdfHighlights([{ index: 0, body: { selector } }]),
    ).toEqual([]);
  });

  it('prefers a selector with valid geometry over an earlier page-only one', () => {
    const selector = [
      { type: 'pdf_region', page: 2 },
      pdfRegionLtWh({ page: 5 }),
    ] as AnnotationSelector[];
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBe(5);
  });

  it('returns undefined for a page-only selector with an invalid page', () => {
    const selector = [
      { type: 'pdf_region', page: 0 },
      { type: 'pdf_bbox', page: 1.5 },
      { type: 'pdf_region', page: '2' },
    ] as unknown as AnnotationSelector[];
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBeUndefined();
  });

  it('ignores the page of a non-PDF selector', () => {
    const selector = [
      { type: 'docx_text_range', page: 2 },
    ] as unknown as AnnotationSelector[];
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBeUndefined();
  });
});

describe('getCitationGroupPage', () => {
  const makeGroup = (
    selector?: AnnotationSelector | AnnotationSelector[],
    overrides: Partial<AnnotationGroup> = {},
  ): AnnotationGroup => {
    const annotation = makeAnnotation(selector);
    return {
      groupKey: 'files/clm.pdf',
      sourceUrl: 'files/clm.pdf',
      sourceName: 'clm.pdf',
      annotations: [annotation],
      primaryAnnotation: annotation,
      ...overrides,
    };
  };

  it('returns the page of a pdf_bbox selector', () => {
    expect(getCitationGroupPage(makeGroup(bbox({ page: 3 })))).toBe(3);
  });

  it('returns the page of a page-only pdf_region selector', () => {
    const selector = { type: 'pdf_region', page: 2 } as AnnotationSelector;
    expect(getCitationGroupPage(makeGroup(selector))).toBe(2);
  });

  it.each([
    [
      'a page-only pdf_region selector',
      { type: 'pdf_region', page: 1 },
      'files/clm.pdf',
    ],
    ['a pdf_bbox selector', bbox({ page: 1 }), 'files/clm.pdf'],
    ['the source URL fragment', undefined, 'files/abc/clm.pdf#page=1'],
  ])('returns undefined for page 1 taken from %s', (_, selector, sourceUrl) => {
    expect(
      getCitationGroupPage(
        makeGroup(selector as AnnotationSelector | undefined, { sourceUrl }),
      ),
    ).toBeUndefined();
  });

  it('falls back to the page fragment of the source URL', () => {
    expect(
      getCitationGroupPage(
        makeGroup(undefined, { sourceUrl: 'files/abc/clm.pdf#page=4' }),
      ),
    ).toBe(4);
  });

  it('returns undefined when neither the selector nor the URL carries a page', () => {
    expect(getCitationGroupPage(makeGroup())).toBeUndefined();
  });

  it.each([
    'clm.pdf, page 1',
    'report.pdf (p. 3)',
    'report.pdf, P.3',
    'report.pdf pp. 3-5',
    'report.pdf pg 3',
    'report.pdf#page=4',
    'report.pdf Page:1',
  ])(
    'returns undefined when the source name %j already mentions a page',
    (sourceName) => {
      expect(
        getCitationGroupPage(makeGroup(bbox({ page: 3 }), { sourceName })),
      ).toBeUndefined();
    },
  );

  it.each(['Group1-2.pdf', 'p2p.pdf', 'map3.pdf', 'pptx-2.pdf'])(
    'returns the page when digits in the source name %j are not a page mention',
    (sourceName) => {
      expect(
        getCitationGroupPage(makeGroup(bbox({ page: 2 }), { sourceName })),
      ).toBe(2);
    },
  );
});

describe('annotationsToPdfHighlights — pdf_region support', () => {
  it('produces the same highlight for pdf_bbox, pdf_region lt/wh, and pdf_region legacy coordinates', () => {
    const annotations: Annotation[] = [
      { index: 0, body: { selector: bbox(EXPECTED_BOX) } },
      { index: 1, body: { selector: pdfRegionLtWh() } },
      { index: 2, body: { selector: pdfRegionLegacy() } },
    ];

    const highlights = annotationsToPdfHighlights(annotations);

    expect(highlights).toHaveLength(3);
    highlights.forEach((highlight) => {
      expect(highlight.bboxes).toEqual([EXPECTED_BOX]);
    });
    expect(highlights[0].bboxes).toEqual(highlights[1].bboxes);
    expect(highlights[1].bboxes).toEqual(highlights[2].bboxes);

    annotations.forEach((annotation) => {
      expect(getAnnotationPdfPage(annotation)).toBe(1);
    });
  });

  it('maps a scalar pdf_region selector to one highlight', () => {
    const annotations: Annotation[] = [
      { index: 0, body: { selector: pdfRegionLtWh({ page: 4 }) } },
    ];

    const highlights = annotationsToPdfHighlights(annotations);

    expect(highlights).toHaveLength(1);
    expect(highlights[0].bboxes).toHaveLength(1);
    expect(highlights[0].bboxes[0].page).toBe(4);
  });

  it('collects boxes from a mixed selector array onto one highlight, ignoring unrelated selector types', () => {
    const annotations: Annotation[] = [
      {
        index: 0,
        body: {
          selector: [
            { type: 'pdf_bbox', page: 2, x1: 0, y1: 0, x2: 10, y2: 10 },
            pdfRegionLtWh({ page: 5 }),
            { type: 'text_character_range', start: 0, end: 1 },
          ],
        },
      },
    ];

    const highlights = annotationsToPdfHighlights(annotations);

    expect(highlights).toHaveLength(1);
    expect(highlights[0].bboxes).toEqual([
      { page: 2, x1: 0, y1: 0, x2: 10, y2: 10 },
      { ...EXPECTED_BOX, page: 5 },
    ]);
    expect(getAnnotationPdfPage(annotations[0])).toBe(2);
  });

  it('skips malformed pdf_region entries without discarding a valid sibling', () => {
    const selector = [
      { type: 'pdf_region', page: 1, bbox: { lt: [1], wh: [2, 3] } },
      {
        type: 'pdf_region',
        page: 0,
        bbox: { left: 0, top: 0, width: 1, height: 1 },
      },
      null,
      pdfRegionLtWh({ page: 6 }),
    ];
    const annotations: Annotation[] = [
      { index: 0, body: { selector: selector as AnnotationSelector[] } },
    ];

    const highlights = annotationsToPdfHighlights(annotations);

    expect(highlights).toHaveLength(1);
    expect(highlights[0].bboxes).toHaveLength(1);
    expect(highlights[0].bboxes[0].page).toBe(6);
    expect(
      getAnnotationPdfPage(makeAnnotation(selector as AnnotationSelector[])),
    ).toBe(6);
  });

  it('rejects a pdf_region selector with a non-finite coordinate', () => {
    const annotations: Annotation[] = [
      { index: 0, body: { selector: pdfRegionLtWh({ wh: [NaN, 1] }) } },
    ];
    expect(annotationsToPdfHighlights(annotations)).toEqual([]);
  });

  it('rejects a pdf_region selector with a missing or non-object bbox', () => {
    const missingBbox = { type: 'pdf_region', page: 1 } as AnnotationSelector;
    const nonObjectBbox = {
      type: 'pdf_region',
      page: 1,
      bbox: 'not-an-object',
    } as unknown as AnnotationSelector;

    expect(
      annotationsToPdfHighlights([
        { index: 0, body: { selector: missingBbox } },
      ]),
    ).toEqual([]);
    expect(
      annotationsToPdfHighlights([
        { index: 0, body: { selector: nonObjectBbox } },
      ]),
    ).toEqual([]);
  });

  it('still yields a box and page for a zero-size pdf_region', () => {
    const selector = pdfRegionLtWh({ page: 5, wh: [0, 0] });
    const annotations: Annotation[] = [{ index: 0, body: { selector } }];

    const highlights = annotationsToPdfHighlights(annotations);

    expect(highlights[0].bboxes).toEqual([
      { page: 5, x1: 58.752, y1: 383.328, x2: 58.752, y2: 383.328 },
    ]);
    expect(getAnnotationPdfPage(makeAnnotation(selector))).toBe(5);
  });

  it('prefers lt/wh over left/top/width/height when a bbox carries both', () => {
    const selector = {
      type: 'pdf_region',
      page: 1,
      bbox: {
        lt: [58.752, 383.328],
        wh: [492.048, 29.304],
        left: 0,
        top: 0,
        width: 1,
        height: 1,
      },
    } as unknown as AnnotationSelector;

    const annotations: Annotation[] = [{ index: 0, body: { selector } }];
    const highlights = annotationsToPdfHighlights(annotations);

    expect(highlights[0].bboxes).toEqual([EXPECTED_BOX]);
  });

  it('produces no highlight and no page for a quote-only annotation with no body.selector', () => {
    const annotations: Annotation[] = [
      {
        index: 0,
        body: {
          quote: 'Some quoted text',
          source: {
            type: 'attachment',
            attachment: { type: 'application/pdf', url: 'files/a.pdf' },
          },
        },
      },
    ];

    expect(annotationsToPdfHighlights(annotations)).toEqual([]);
    expect(getAnnotationPdfPage(annotations[0])).toBeUndefined();
  });
});

const docxSelector = (
  overrides: Partial<DocxRangeSelector> = {},
): DocxRangeSelector => ({
  type: 'docx_text_range',
  story: 'body',
  path: [3, 1],
  start: 0,
  end: 5,
  text: 'Hello',
  ...overrides,
});

const pptxSelector = (
  overrides: Partial<PptxRangeSelector> = {},
): PptxRangeSelector => ({
  type: 'pptx_text_range',
  slide: 1,
  shape_id: '7',
  start: 0,
  end: 5,
  text: 'Hello',
  ...overrides,
});

const excelSelector = (
  overrides: Partial<ExcelRcRangeSelector> = {},
): ExcelRcRangeSelector => ({
  type: 'excel_rc_range',
  sheet: 'Sheet1',
  start: { row: 14, col: 3 },
  ...overrides,
});

describe('isDocxRangeSelector', () => {
  it('accepts a full docx_text_range selector', () => {
    expect(isDocxRangeSelector(docxSelector())).toBe(true);
  });

  it('rejects a _range-suffixed selector missing the DOCX field set', () => {
    const partial = { type: 'docx_text_range', start: 0, end: 5 };
    expect(isDocxRangeSelector(partial as AnnotationSelector)).toBe(false);
  });

  it('does not also match a pptx_text_range selector', () => {
    expect(isDocxRangeSelector(pptxSelector() as AnnotationSelector)).toBe(
      false,
    );
  });
});

describe('isPptxRangeSelector', () => {
  it('accepts a full pptx_text_range selector', () => {
    expect(isPptxRangeSelector(pptxSelector())).toBe(true);
  });

  it('rejects a _range-suffixed selector missing the PPTX field set', () => {
    const partial = { type: 'pptx_text_range', start: 0, end: 5 };
    expect(isPptxRangeSelector(partial as AnnotationSelector)).toBe(false);
  });

  it('does not also match a docx_text_range selector', () => {
    expect(isPptxRangeSelector(docxSelector() as AnnotationSelector)).toBe(
      false,
    );
  });
});

describe('isExcelRcRangeSelector', () => {
  it('accepts the confirmed literal', () => {
    expect(isExcelRcRangeSelector(excelSelector())).toBe(true);
  });

  it('rejects the same fields under a different type', () => {
    const wrongType = { ...excelSelector(), type: 'excel_range' };
    expect(isExcelRcRangeSelector(wrongType as AnnotationSelector)).toBe(false);
  });

  it('accepts end: null and an omitted end identically', () => {
    expect(isExcelRcRangeSelector(excelSelector({ end: null }))).toBe(true);
    expect(isExcelRcRangeSelector(excelSelector())).toBe(true);
  });
});

describe('annotationToOfficeHighlightLocations', () => {
  it('normalises a valid DOCX selector with endExclusive === end (already exclusive on the wire)', () => {
    const [location] = annotationToOfficeHighlightLocations(
      makeAnnotation(docxSelector({ start: 5, end: 6 })),
    );
    expect(location).toMatchObject({ start: 5, endExclusive: 6 });
  });

  it('boundary: start: 5, end: 6 slices to exactly one character', () => {
    const [location] = annotationToOfficeHighlightLocations(
      makeAnnotation(docxSelector({ start: 5, end: 6, text: 'H' })),
    );
    expect(location).toBeDefined();
    if (location?.type === 'docx_text_range') {
      expect('12345H'.slice(location.start, location.endExclusive)).toBe('H');
    }
  });

  it('boundary: start: 0, end: 10 against 10-character text is not out of bounds', () => {
    const text = '0123456789';
    const [location] = annotationToOfficeHighlightLocations(
      makeAnnotation(docxSelector({ start: 0, end: 10, text })),
    );
    expect(location).toBeDefined();
    if (location?.type === 'docx_text_range') {
      expect(text.slice(location.start, location.endExclusive)).toBe(text);
    }
  });

  it('rejects end < start', () => {
    const result = annotationToOfficeHighlightLocations(
      makeAnnotation(docxSelector({ start: 5, end: 3 })),
    );
    expect(result).toHaveLength(0);
  });

  it('rejects non-integer start and non-numeric end', () => {
    const result = annotationToOfficeHighlightLocations(
      makeAnnotation(
        docxSelector({ start: 1.5 }) as unknown as DocxRangeSelector,
      ),
    );
    expect(result).toHaveLength(0);
  });

  it('keeps only the valid entry in a selector array with one invalid entry', () => {
    const result = annotationToOfficeHighlightLocations(
      makeAnnotation([
        docxSelector({ start: 5, end: 3 }),
        docxSelector(),
      ] as AnnotationSelector[]),
    );
    expect(result).toHaveLength(1);
  });

  it('produces one highlight with two locations for an array of two valid selectors', () => {
    const result = annotationToOfficeHighlightLocations(
      makeAnnotation([docxSelector(), pptxSelector()] as AnnotationSelector[]),
    );
    expect(result).toHaveLength(2);
  });

  it('rejects an XLSX multi-row range and accepts a same-row range', () => {
    const multiRow = annotationToOfficeHighlightLocations(
      makeAnnotation(
        excelSelector({ end: { row: 15, col: 6 } }) as AnnotationSelector,
      ),
    );
    expect(multiRow).toHaveLength(0);

    const sameRow = annotationToOfficeHighlightLocations(
      makeAnnotation(
        excelSelector({ end: { row: 14, col: 6 } }) as AnnotationSelector,
      ),
    );
    expect(sameRow).toHaveLength(1);
  });

  it('treats end: null and an omitted end identically as a single cell', () => {
    const withNull = annotationToOfficeHighlightLocations(
      makeAnnotation(excelSelector({ end: null }) as AnnotationSelector),
    );
    const omitted = annotationToOfficeHighlightLocations(
      makeAnnotation(excelSelector()),
    );
    expect(withNull).toEqual(omitted);
  });

  it('rejects slide: 0, row: 0, col: 0, and an empty sheet', () => {
    expect(
      annotationToOfficeHighlightLocations(
        makeAnnotation(pptxSelector({ slide: 0 })),
      ),
    ).toHaveLength(0);
    expect(
      annotationToOfficeHighlightLocations(
        makeAnnotation(excelSelector({ start: { row: 0, col: 1 } })),
      ),
    ).toHaveLength(0);
    expect(
      annotationToOfficeHighlightLocations(
        makeAnnotation(excelSelector({ start: { row: 1, col: 0 } })),
      ),
    ).toHaveLength(0);
    expect(
      annotationToOfficeHighlightLocations(
        makeAnnotation(excelSelector({ sheet: '' })),
      ),
    ).toHaveLength(0);
  });

  it('produces no locations and does not throw for an annotation with no selector', () => {
    expect(annotationToOfficeHighlightLocations(makeAnnotation())).toEqual([]);
  });

  it('lets an unrecognised type satisfy AnnotationSelector through the open branch, yielding no location', () => {
    const result = annotationToOfficeHighlightLocations(
      makeAnnotation({
        type: 'something_else',
      } as AnnotationSelector),
    );
    expect(result).toHaveLength(0);
  });
});

describe('annotationHighlightId', () => {
  /*
   * [#8907](https://github.com/epam/ai-dial-chat/issues/8907): ids used to be the annotation's position inside the list the
   * caller gathered, so every single-annotation `cit` group resolved to '0'
   * and the canvas could not tell two citations of one document apart.
   */
  const citAnnotation = (
    citId: string | undefined,
    selector: unknown,
    index?: number,
  ): Annotation => ({
    ...(index != null ? { index } : {}),
    ...(citId != null
      ? { target: { selector: { type: 'html_tag', tag: 'cit', id: citId } } }
      : {}),
    body: {
      source: {
        type: 'attachment',
        attachment: { type: MIMEType.PDF, url: 'files/bucket/report.pdf' },
      },
      selector: selector as NonNullable<Annotation['body']>['selector'],
    },
  });

  const docxRange = (overrides: Record<string, unknown> = {}) => ({
    type: 'docx_text_range',
    story: 'body',
    path: [3, 1],
    start: 0,
    end: 5,
    text: 'Hello',
    ...overrides,
  });

  it('agrees with the id annotationsToPdfHighlights assigns to the same annotation', () => {
    const annotation = citAnnotation('c1', bbox({ page: 4, y1: 20, y2: 30 }));
    const [highlight] = annotationsToPdfHighlights([annotation]);

    expect(annotationHighlightId(annotation, 0)).toBe(highlight.id);
  });

  it('uses the wire-supplied index when present', () => {
    const annotation = citAnnotation('c1', bbox({ page: 4 }), 7);

    expect(annotationHighlightId(annotation, 0)).toBe('7');
    expect(annotationsToPdfHighlights([annotation])[0].id).toBe('7');
  });

  it('distinguishes two citations of the same page by their geometry', () => {
    const top = citAnnotation('c1', bbox({ page: 4, y1: 20, y2: 30 }));
    const bottom = citAnnotation('c2', bbox({ page: 4, y1: 700, y2: 720 }));

    expect(annotationHighlightId(top, 0)).not.toBe(
      annotationHighlightId(bottom, 0),
    );
  });

  it('distinguishes two citations that differ only by cit id', () => {
    const selector = bbox({ page: 4, y1: 20, y2: 30 });

    expect(annotationHighlightId(citAnnotation('c1', selector), 0)).not.toBe(
      annotationHighlightId(citAnnotation('c2', selector), 0),
    );
  });

  it('distinguishes two Office ranges sharing one cit id', () => {
    const first = citAnnotation('c1', docxRange({ start: 0, end: 5 }));
    const second = citAnnotation('c1', docxRange({ start: 40, end: 60 }));

    expect(annotationHighlightId(first, 0)).not.toBe(
      annotationHighlightId(second, 1),
    );
  });

  it('is stable across repeated calls for the same annotation', () => {
    const annotation = citAnnotation('c1', bbox({ page: 4, y1: 20, y2: 30 }));

    expect(annotationHighlightId(annotation, 0)).toBe(
      annotationHighlightId(annotation, 9),
    );
  });

  it('falls back to the input position for an annotation with neither an index, a cit id, nor a selector', () => {
    const annotation: Annotation = {
      body: {
        source: {
          type: 'attachment',
          attachment: { type: MIMEType.PDF, url: 'files/bucket/report.pdf' },
        },
      },
    };

    expect(annotationHighlightId(annotation, 3)).toBe('3');
  });

  it.each([
    ['a pdf citation', bbox({ page: 4, y1: 20, y2: 30 })],
    ['an office citation', docxRange()],
  ])('produces a CSS-attribute-selector-safe id for %s', (_label, selector) => {
    /*
     * `@epam/pdf-highlighter-kit` interpolates the id into
     *   `[data-term-id="<id>"]`, so a quote or bracket would break styling.
     */
    expect(annotationHighlightId(citAnnotation('c1', selector), 0)).toMatch(
      /^[A-Za-z0-9_-]+$/,
    );
  });
});

describe('annotationHighlightIds', () => {
  const withIndex = (
    index: number | undefined,
    selector: unknown,
  ): Annotation => ({
    ...(index != null ? { index } : {}),
    body: {
      source: {
        type: 'attachment',
        attachment: { type: MIMEType.PDF, url: 'files/bucket/report.pdf' },
      },
      selector: selector as NonNullable<Annotation['body']>['selector'],
    },
  });

  it('keeps unambiguous wire indices unchanged', () => {
    const ids = annotationHighlightIds([
      withIndex(0, bbox({ page: 1 })),
      withIndex(1, bbox({ page: 2 })),
      withIndex(2, bbox({ page: 3 })),
    ]);

    expect(ids).toEqual(['0', '1', '2']);
  });

  it('gives two annotations repeating one wire index distinct ids', () => {
    const ids = annotationHighlightIds([
      withIndex(0, bbox({ page: 1 })),
      withIndex(0, bbox({ page: 2 })),
    ]);

    expect(ids[0]).toBe('0');
    expect(ids[1]).not.toBe(ids[0]);
    expect(ids[1]).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('never mints a disambiguated id that equals another entry’s own id', () => {
    const ids = annotationHighlightIds([
      withIndex(0, bbox({ page: 1 })),
      withIndex(0, bbox({ page: 2 })),
      withIndex(0, bbox({ page: 3 })),
    ]);

    expect(new Set(ids).size).toBe(3);
  });

  it('separates a wire index from an equal positional fallback', () => {
    const noIdentity: Annotation = {
      body: {
        source: {
          type: 'attachment',
          attachment: { type: MIMEType.PDF, url: 'files/bucket/report.pdf' },
        },
      },
    };
    const ids = annotationHighlightIds([
      withIndex(1, bbox({ page: 1 })),
      noIdentity,
    ]);

    expect(ids[0]).toBe('1');
    expect(ids[1]).not.toBe('1');
  });

  it('matches annotationHighlightId for each entry when nothing collides', () => {
    const list = [
      withIndex(undefined, bbox({ page: 1, y1: 10 })),
      withIndex(4, bbox({ page: 2 })),
    ];

    expect(annotationHighlightIds(list)).toEqual(
      list.map((a, i) => annotationHighlightId(a, i)),
    );
  });

  it('is what annotationsToPdfHighlights assigns, so repeated indices do not collide', () => {
    const list = [
      withIndex(0, bbox({ page: 1 })),
      withIndex(0, bbox({ page: 2 })),
    ];
    const highlights = annotationsToPdfHighlights(list);

    expect(highlights).toHaveLength(2);
    expect(highlights.map((h) => h.id)).toEqual(annotationHighlightIds(list));
    expect(highlights[0].id).not.toBe(highlights[1].id);
  });
});

describe('resolveMessageAnnotations', () => {
  const xlsxMessage = (): Message => ({
    role: MessageRole.Assistant,
    content: 'Budget<cit data-id="xlsx-1"></cit>',
    timestamp: '2026-09-08T10:16:43.739Z',
    custom_content: {
      annotations: [
        {
          target: { selector: { type: 'html_tag', tag: 'cit', id: 'xlsx-1' } },
          body: {
            source: {
              type: 'attachment',
              attachment: {
                type: MIMEType.PDF,
                url: 'files/account/uploads/budget.xlsx',
                title: 'budget.xlsx',
              },
            },
          },
        },
      ],
    },
  });

  it('repairs a persisted html_tag XLSX annotation previously mislabeled as PDF', () => {
    const message = xlsxMessage();

    const result = resolveMessageAnnotations(message);

    expect(result[0].body?.source?.attachment.type).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(
      message.custom_content?.annotations?.[0].body?.source?.attachment.type,
    ).toBe(MIMEType.PDF);
  });

  it('normalizes the raw wire format from custom_fields when custom_content has none', () => {
    const message = {
      role: MessageRole.Assistant,
      content: 'Budget<cit data-id="xlsx-1"></cit>',
      timestamp: '2026-09-08T10:16:43.739Z',
      custom_fields: {
        annotations: [
          {
            target: { selector: { type: 'html_tag', tag: 'cit', id: 'x' } },
            body: {
              title: 'budget.xlsx',
              source: {
                type: 'attachment',
                url: 'files/account/uploads/budget.xlsx',
              },
            },
          },
        ],
      },
    } as Message;

    const result = resolveMessageAnnotations(message);

    expect(result).toHaveLength(1);
    expect(result[0].body?.source?.attachment.url).toBe(
      'files/account/uploads/budget.xlsx',
    );
  });

  it('returns an empty list when the message carries no annotations', () => {
    expect(
      resolveMessageAnnotations({
        role: MessageRole.Assistant,
        content: 'No citations',
        timestamp: '2026-09-08T10:16:43.739Z',
      }),
    ).toEqual([]);
  });
});
