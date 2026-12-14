import {
  AttachmentType,
  RequestStatus,
  type DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import { partitionInlineHtmlWidgets } from '../inline-html-widgets';

const make = (
  id: string,
  contentType: string,
  overrides: Partial<DisplayAttachment> = {},
): DisplayAttachment => ({
  id,
  name: id,
  contentType,
  type: AttachmentType.File,
  status: RequestStatus.Idle,
  url: `files/bucket/${id}`,
  ...overrides,
});

describe('partitionInlineHtmlWidgets', () => {
  it('returns empty lists for no attachments', () => {
    expect(partitionInlineHtmlWidgets([])).toEqual({ widgets: [], rest: [] });
  });

  it('splits marked attachments from the rest, keeping each list in order', () => {
    const a = make('a', 'text/html;profile=dial-inline');
    const pdf = make('pdf', 'application/pdf');
    const b = make('b', 'Text/HTML; charset=utf-8; Profile="dial-inline"');
    const html = make('html', 'text/html');

    const result = partitionInlineHtmlWidgets([a, pdf, b, html]);

    expect(result.widgets).toEqual([a, b]);
    expect(result.rest).toEqual([pdf, html]);
  });

  it('treats a plain or differently profiled text/html attachment as not a widget', () => {
    const plain = make('plain', 'text/html');
    const mcp = make('mcp', 'text/html;profile=mcp-app');

    expect(partitionInlineHtmlWidgets([plain, mcp])).toEqual({
      widgets: [],
      rest: [plain, mcp],
    });
  });

  it('accepts an attachment carried as inline data', () => {
    const inline = make('inline', 'text/html;profile=dial-inline', {
      url: undefined,
      data: 'PHA+aGk8L3A+',
    });

    expect(partitionInlineHtmlWidgets([inline]).widgets).toEqual([inline]);
  });

  it('skips a reference-only attachment and one with no source', () => {
    const reference = make('ref', 'text/html;profile=dial-inline', {
      url: undefined,
      referenceUrl: 'files/bucket/ref.html',
    });
    const empty = make('empty', 'text/html;profile=dial-inline', {
      url: undefined,
    });

    expect(partitionInlineHtmlWidgets([reference, empty])).toEqual({
      widgets: [],
      rest: [reference, empty],
    });
  });
});
