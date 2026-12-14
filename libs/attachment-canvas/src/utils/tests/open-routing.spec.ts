import type {
  CustomVisualizer,
  DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import { AttachmentContentType } from '../../types/attachment-canvas';
import { getLoadingContentType } from '../open-routing';

const VISUALIZER: CustomVisualizer = {
  title: 'my-viz',
  description: 'test viz',
  icon: 'icon.svg',
  contentType: 'application/vnd.plotly.v1+json',
  url: 'https://viz.example.com',
  requestTimeout: 5000,
};

const makeFile = (name: string, contentType: string): DisplayAttachment => ({
  id: name,
  name,
  contentType,
  type: AttachmentType.File,
  status: RequestStatus.Idle,
});

describe('getLoadingContentType', () => {
  it('reports a PDF by MIME type or by extension', () => {
    expect(getLoadingContentType(makeFile('doc', 'application/pdf'), [])).toBe(
      AttachmentContentType.Pdf,
    );
    expect(
      getLoadingContentType(
        makeFile('doc.pdf', 'application/octet-stream'),
        [],
      ),
    ).toBe(AttachmentContentType.Pdf);
  });

  it('reports a PDF whose MIME type carries parameters', () => {
    expect(
      getLoadingContentType(
        makeFile('doc', 'Application/PDF; charset=utf-8'),
        [],
      ),
    ).toBe(AttachmentContentType.Pdf);
  });

  it('reports a file a custom visualizer renders, so the skeleton is a media block', () => {
    expect(
      getLoadingContentType(
        makeFile('chart.json', 'application/vnd.plotly.v1+json'),
        [VISUALIZER],
      ),
    ).toBe(AttachmentContentType.Visualizer);
  });

  it('reports nothing for a type it cannot tell before the content loads', () => {
    expect(
      getLoadingContentType(makeFile('notes.md', 'text/markdown'), []),
    ).toBeUndefined();
  });
});
