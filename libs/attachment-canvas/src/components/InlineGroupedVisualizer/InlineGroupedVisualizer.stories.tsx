import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AttachmentContentType } from '../../types/attachment-canvas';
import { InlineGroupedVisualizer } from './InlineGroupedVisualizer';

const meta = {
  component: InlineGroupedVisualizer,
  tags: ['autodocs'],
  args: {
    /* A blank page never answers the handshake, so the visualizer stays in
       its loading state; a working visualizer needs a separately hosted app. */
    content: {
      type: AttachmentContentType.GroupedVisualizer,
      url: 'about:blank',
      attachments: [],
      layout: { themeId: 'light' },
      visualizerName: 'Sales dashboard',
    },
    height: 240,
    expandAriaLabel: 'Open in canvas',
    onExpand: fn(),
  },
} satisfies Meta<typeof InlineGroupedVisualizer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Waiting for the visualizer to announce itself. */
export const Loading: Story = {
  args: { loadingLabel: 'Loading visualizer' },
};

/** Without the frame's border, background and divider. */
export const Borderless: Story = {
  args: { isBorderless: true },
};

/** The header keeps its actions but drops the title. */
export const TitleHidden: Story = {
  args: { isTitleHidden: true },
};
