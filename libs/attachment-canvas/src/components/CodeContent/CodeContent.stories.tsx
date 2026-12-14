import { CodeBlockTheme } from '@epam/ai-dial-chat-shared';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  LONG_CODE,
  SAMPLE_PLAIN_TEXT,
  SAMPLE_TYPESCRIPT,
} from '../../stories/fixtures';
import { AttachmentContentType } from '../../types/attachment-canvas';
import { CodeContent } from './CodeContent';

const meta = {
  component: CodeContent,
  tags: ['autodocs'],
  args: {
    content: {
      type: AttachmentContentType.Code,
      text: SAMPLE_TYPESCRIPT,
      language: 'typescript',
    },
  },
} satisfies Meta<typeof CodeContent>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Highlighted TypeScript on the light code theme. */
export const Default: Story = {};

/** The dark code theme. */
export const DarkTheme: Story = {
  args: { codeBlockTheme: CodeBlockTheme.Dark },
  decorators: [
    (Story) => (
      <div className="bg-layer-3 rounded-lg p-2">
        <Story />
      </div>
    ),
  ],
};

/** Without a language the text is plain monospace. */
export const PlainText: Story = {
  args: {
    content: { type: AttachmentContentType.Code, text: SAMPLE_PLAIN_TEXT },
  },
};

/** A long file: lines stay unwrapped and scroll. */
export const LongContent: Story = {
  args: {
    content: {
      type: AttachmentContentType.Code,
      text: LONG_CODE,
      language: 'typescript',
    },
  },
};
