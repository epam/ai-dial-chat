import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  LONG_CODE,
  SAMPLE_HTML,
  SAMPLE_JSON,
  SAMPLE_MARKDOWN,
  SAMPLE_PLAIN_TEXT,
} from '../../stories/fixtures';
import {
  AttachmentContentType,
  AttachmentErrorType,
} from '../../types/attachment-canvas';
import { AttachmentCanvas } from './AttachmentCanvas';

const meta = {
  component: AttachmentCanvas,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  /* Below 1280px the panel switches to its overlay layout; the desktop viewport shows the docked one. */
  globals: { viewport: { value: 'desktop', isRotated: false } },
  decorators: [
    (Story) => (
      /* The panel is a flex sibling of the chat area; a bounded overlay is positioned against this wrapper. */
      <div className="relative flex h-[640px] overflow-hidden bg-layer-base">
        <div className="dial-small-text flex-1 p-4 text-secondary">
          Chat area
        </div>
        <Story />
      </div>
    ),
  ],
  args: {
    isOpen: true,
    fileName: 'report.md',
    labels: { ariaLabel: 'Attachment preview' },
    content: { type: AttachmentContentType.Markdown, text: SAMPLE_MARKDOWN },
    defaultWidth: 640,
    onClose: fn(),
    onRetry: fn(),
    onDownload: fn(),
    onCopyText: fn(),
    onCopyMarkdown: fn(),
    onCopyJson: fn(),
  },
} satisfies Meta<typeof AttachmentCanvas>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Markdown with the copy-as-Markdown and download actions in the header. */
export const Markdown: Story = {};

/** Plain text with the copy-text action. */
export const PlainText: Story = {
  args: {
    fileName: 'notes.txt',
    content: { type: AttachmentContentType.PlainText, text: SAMPLE_PLAIN_TEXT },
  },
};

/** JSON with the copy-as-JSON action. */
export const Json: Story = {
  args: {
    fileName: 'run.json',
    content: { type: AttachmentContentType.Json, value: SAMPLE_JSON },
  },
};

/** Source code; a long file scrolls inside the panel. */
export const Code: Story = {
  args: {
    fileName: 'handlers.ts',
    content: {
      type: AttachmentContentType.Code,
      text: LONG_CODE,
      language: 'typescript',
    },
  },
};

/** HTML adds the rendered/source toggle to the header. */
export const Html: Story = {
  args: {
    fileName: 'page.html',
    content: { type: AttachmentContentType.Html, srcdoc: SAMPLE_HTML },
  },
};

/** The panel is open before its content has resolved. */
export const Loading: Story = {
  args: {
    isLoading: true,
    loadingContentType: AttachmentContentType.Markdown,
  },
};

/** The file failed to load; the header offers a retry. */
export const LoadError: Story = {
  args: {
    content: {
      type: AttachmentContentType.Error,
      errorType: AttachmentErrorType.LoadFailed,
    },
  },
};

/** A file name longer than the header: the title is cut and the actions stay visible. Switch Direction to RTL to see it mirror. */
export const LongFileName: Story = {
  args: {
    fileName:
      'quarterly-revenue-and-forecast-review-for-all-regions-2026-final-v3-تقرير-الإيرادات-الفصلية.md',
  },
};

/** Host-supplied controls before the title. */
export const WithLeftActions: Story = {
  args: {
    leftActions: <span className="dial-small-text px-2">Draft</span>,
  },
};

/** Phone layout: drag-to-resize is off. Pair it with the Mobile viewport. */
export const Mobile: Story = {
  globals: { viewport: { value: 'mobile', isRotated: false } },
  args: { isMobile: true },
};

/** Bounded inline-end overlay that closes on Escape. */
export const BoundedOverlay: Story = {
  args: { isBoundedOverlay: true },
};

/** Closed: nothing is rendered visibly. */
export const Closed: Story = {
  args: { isOpen: false },
};
