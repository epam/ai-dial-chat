import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import {
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
  HTML_PREVIEW_FRAME_SIZE_MESSAGE,
} from '../../constants/html-preview';
import { createHtmlBootstrapUrl, SAMPLE_HTML } from '../../stories/fixtures';
import { HtmlInlinePreview } from './HtmlInlinePreview';

const meta = {
  component: HtmlInlinePreview,
  tags: ['autodocs'],
  args: {
    title: 'report.html',
    bootstrapUrl: createHtmlBootstrapUrl(
      HTML_PREVIEW_FRAME_RENDER_MESSAGE,
      HTML_PREVIEW_FRAME_SIZE_MESSAGE,
    ),
    loadHtml: (): Promise<string | null> => Promise.resolve(SAMPLE_HTML),
    onOpenInCanvas: fn(),
    onDownload: fn(),
  },
} satisfies Meta<typeof HtmlInlinePreview>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The HTML resolves and renders in a sandboxed frame sized to its content. */
export const Default: Story = {};

/** The text is still loading: a skeleton holds the frame's place. */
export const Loading: Story = {
  args: { loadHtml: () => new Promise<string | null>(() => undefined) },
};

/** Loading the text failed. */
export const LoadError: Story = {
  args: {
    loadHtml: () => Promise.reject<string | null>(new Error('Network error')),
  },
};

/** The preview is open in the canvas, so the inline frame says so. */
export const OpenedInCanvas: Story = {
  args: { isOpenedInCanvas: true },
};

/** A small `maxHeight` caps the frame and its content scrolls. */
export const CappedHeight: Story = {
  args: { maxHeight: 120 },
};
