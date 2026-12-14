import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { AttachmentContentType } from '../../types/attachment-canvas';
import { McpAppCanvasRenderer } from './McpAppCanvasRenderer';

const meta = {
  component: McpAppCanvasRenderer,
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div className="h-80 overflow-hidden rounded-lg border border-primary">
        <Story />
      </div>
    ),
  ],
  args: {
    /* An MCP App runs inside a sandbox proxy served from a separate origin,
       which Storybook does not start. A blank proxy never completes the
       `ui/initialize` handshake, so the renderer shows its pending state. */
    content: {
      type: AttachmentContentType.McpApp,
      html: '<!doctype html><html><body><p>MCP App</p></body></html>',
      sandboxUrl: 'about:blank',
      onToolCall: fn(),
    },
  },
} satisfies Meta<typeof McpAppCanvasRenderer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The app is mounted and waiting for its handshake. */
export const Loading: Story = {};
