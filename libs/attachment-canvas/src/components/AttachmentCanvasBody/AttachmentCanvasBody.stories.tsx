import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  createSampleAudioUrl,
  createSampleCsvUrl,
  createSampleDocxUrl,
  createSamplePdfBlob,
  LONG_CODE,
  SAMPLE_HTML,
  SAMPLE_IMAGE_URL,
  SAMPLE_JSON,
  SAMPLE_MARKDOWN,
  SAMPLE_MARKDOWN_TABLE,
  SAMPLE_PLAIN_TEXT,
  SAMPLE_TYPESCRIPT,
} from '../../stories/fixtures';
import { configureStoryPdfWorker } from '../../stories/pdf-worker';
import {
  AttachmentContentType,
  AttachmentErrorType,
  OoxmlFileType,
} from '../../types/attachment-canvas';
import { AttachmentCanvasBody } from './AttachmentCanvasBody';

const BODY_HEIGHT = 520;

const meta = {
  component: AttachmentCanvasBody,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div
        className="bg-layer-3 overflow-hidden rounded-lg border border-primary"
        style={{ height: BODY_HEIGHT }}
      >
        <Story />
      </div>
    ),
  ],
  args: {
    content: { type: AttachmentContentType.PlainText, text: SAMPLE_PLAIN_TEXT },
    onRetry: fn(),
  },
} satisfies Meta<typeof AttachmentCanvasBody>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Plain text, shown in a monospace block. */
export const PlainText: Story = {};

/** Markdown with headings, a list, a table, a quote and a code block. */
export const Markdown: Story = {
  args: {
    content: { type: AttachmentContentType.Markdown, text: SAMPLE_MARKDOWN },
  },
};

/** A table opened on its own from a message; copy and CSV download sit above it. */
export const MarkdownTable: Story = {
  args: {
    content: {
      type: AttachmentContentType.MarkdownTable,
      text: SAMPLE_MARKDOWN_TABLE,
    },
    tableDownloadFilename: 'revenue.csv',
  },
};

/** An already-parsed JSON value in the collapsible tree viewer. */
export const Json: Story = {
  args: {
    content: { type: AttachmentContentType.Json, value: SAMPLE_JSON },
  },
};

/** Syntax-highlighted source; the highlighter engine loads on demand. */
export const Code: Story = {
  args: {
    content: {
      type: AttachmentContentType.Code,
      text: SAMPLE_TYPESCRIPT,
      language: 'typescript',
    },
  },
};

/** No language: plain monospace without highlighting. */
export const CodeWithoutLanguage: Story = {
  args: {
    content: { type: AttachmentContentType.Code, text: SAMPLE_TYPESCRIPT },
  },
};

/** More lines than fit: the body scrolls. */
export const LongCode: Story = {
  args: {
    content: {
      type: AttachmentContentType.Code,
      text: LONG_CODE,
      language: 'typescript',
    },
  },
};

/** An image from a URL. */
export const Image: Story = {
  args: {
    content: { type: AttachmentContentType.Image, url: SAMPLE_IMAGE_URL },
  },
};

/** The browser's audio player for a short generated tone. */
export const Audio: Story = {
  args: {
    content: {
      type: AttachmentContentType.Audio,
      url: createSampleAudioUrl(),
      mimeType: 'audio/wav',
    },
  },
};

/** An HTML document rendered in a sandboxed frame. */
export const Html: Story = {
  args: {
    content: { type: AttachmentContentType.Html, srcdoc: SAMPLE_HTML },
  },
};

/** The same document with the host's "view source" toggle on. */
export const HtmlSource: Story = {
  args: {
    content: { type: AttachmentContentType.Html, srcdoc: SAMPLE_HTML },
    isHtmlSourceView: true,
  },
};

/** A two-page PDF built in memory, with the viewer's own toolbar and thumbnails. */
export const Pdf: Story = {
  args: {
    content: { type: AttachmentContentType.Pdf, url: 'sample.pdf' },
    loadPdf: () =>
      Promise.resolve(createSamplePdfBlob(['First page', 'Second page'])),
    configurePdfWorker: configureStoryPdfWorker,
  },
};

/** The PDF without the viewer's toolbar, for hosts that draw their own header. */
export const PdfWithoutToolbar: Story = {
  args: { ...Pdf.args, hidePdfToolbar: true },
};

/** A Word document rendered by the OOXML viewer. */
export const Docx: Story = {
  args: {
    content: {
      type: AttachmentContentType.Ooxml,
      format: OoxmlFileType.Docx,
      url: createSampleDocxUrl(),
    },
  },
};

/** A CSV file shown as a spreadsheet. */
export const Csv: Story = {
  args: {
    content: {
      type: AttachmentContentType.Ooxml,
      format: OoxmlFileType.Csv,
      url: createSampleCsvUrl(),
    },
  },
};

/** Content is still being resolved: the skeleton matches the content type. */
export const Loading: Story = {
  args: { isLoading: true, loadingContentType: AttachmentContentType.Markdown },
};

/** The same wait for a PDF, which shows a document-shaped placeholder. */
export const LoadingPdf: Story = {
  args: { isLoading: true, loadingContentType: AttachmentContentType.Pdf },
};

/** A format that cannot be previewed. */
export const Unsupported: Story = {
  args: { content: { type: AttachmentContentType.Unsupported } },
};

/** The file failed to load; the retry control calls `onRetry`. */
export const LoadError: Story = {
  args: {
    content: {
      type: AttachmentContentType.Error,
      errorType: AttachmentErrorType.LoadFailed,
    },
  },
};

/** The user may not open the file. */
export const Forbidden: Story = {
  args: {
    content: {
      type: AttachmentContentType.Error,
      errorType: AttachmentErrorType.Forbidden,
    },
  },
};
