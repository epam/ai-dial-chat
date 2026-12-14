import { Button } from '@epam/ai-dial-ui-kit';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useCallback, type FC } from 'react';
import {
  AttachmentCanvasProvider,
  useAttachmentCanvas,
} from '../../context/AttachmentCanvasContext';
import {
  SAMPLE_JSON,
  SAMPLE_MARKDOWN,
  SAMPLE_PLAIN_TEXT,
} from '../../stories/fixtures';
import {
  AttachmentContentType,
  AttachmentErrorType,
} from '../../types/attachment-canvas';
import { AttachmentCanvasContainer } from './AttachmentCanvasContainer';

/* The host side of the canvas: buttons stand in for message attachments and
   open the canvas through the same context a host's `useOpenAttachmentCanvas`
   writes to. */
const AttachmentList: FC = () => {
  const { openCanvas, openCanvasLoading } = useAttachmentCanvas();

  const openFailing = useCallback(() => {
    openCanvasLoading('broken.pdf', 'broken', AttachmentContentType.Pdf);
    setTimeout(() => {
      openCanvas(
        {
          type: AttachmentContentType.Error,
          errorType: AttachmentErrorType.LoadFailed,
        },
        'broken.pdf',
        'broken',
        openFailing,
      );
    }, 1200);
  }, [openCanvas, openCanvasLoading]);

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        label="Open Markdown"
        onClick={() =>
          openCanvas(
            { type: AttachmentContentType.Markdown, text: SAMPLE_MARKDOWN },
            'report.md',
            'markdown',
          )
        }
      />
      <Button
        label="Open text"
        onClick={() =>
          openCanvas(
            {
              type: AttachmentContentType.PlainText,
              text: SAMPLE_PLAIN_TEXT,
            },
            'notes.txt',
            'text',
          )
        }
      />
      <Button
        label="Open JSON"
        onClick={() =>
          openCanvas(
            { type: AttachmentContentType.Json, value: SAMPLE_JSON },
            'run.json',
            'json',
          )
        }
      />
      <Button label="Open a file that fails" onClick={openFailing} />
    </div>
  );
};

const meta = {
  component: AttachmentCanvasContainer,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  /* Below 1280px the panel switches to its overlay layout; the desktop viewport shows the docked one. */
  globals: { viewport: { value: 'desktop', isRotated: false } },
  decorators: [
    (Story) => (
      <AttachmentCanvasProvider>
        <div className="relative flex h-[640px] overflow-hidden bg-layer-base">
          <div className="flex-1 p-4">
            <AttachmentList />
          </div>
          <Story />
        </div>
      </AttachmentCanvasProvider>
    ),
  ],
  args: { defaultWidth: 640 },
} satisfies Meta<typeof AttachmentCanvasContainer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Opens from the buttons; the header's close, download and copy actions work on the opened content. */
export const Default: Story = {};

/** Phone layout: no drag-to-resize. */
export const Mobile: Story = {
  globals: { viewport: { value: 'mobile', isRotated: false } },
  args: { isMobile: true },
};
