import {
  AttachmentType,
  MessageRole,
  RequestStatus,
  type DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useInlineHtmlWidgets } from '../useInlineHtmlWidgets';

const make = (id: string, contentType: string): DisplayAttachment => ({
  id,
  name: id,
  contentType,
  type: AttachmentType.File,
  status: RequestStatus.Idle,
  url: `files/bucket/${id}`,
});

const WIDGET_TYPE = 'text/html;profile=dial-inline';
const widgetA = make('a', WIDGET_TYPE);
const pdf = make('pdf', 'application/pdf');
const widgetB = make('b', WIDGET_TYPE);
const plainHtml = make('html', 'text/html');
const ATTACHMENTS = [widgetA, pdf, widgetB, plainHtml];

interface HookProps {
  isFeatureOn?: boolean;
  role?: MessageRole;
  isStreaming?: boolean;
  canOpenInCanvas?: boolean;
  attachments?: DisplayAttachment[];
}

const renderWidgets = (initial: HookProps = {}) =>
  renderHook(
    (props: HookProps) =>
      useInlineHtmlWidgets({
        isFeatureOn: props.isFeatureOn ?? true,
        role: props.role ?? MessageRole.Assistant,
        isStreaming: props.isStreaming ?? false,
        canOpenInCanvas: props.canOpenInCanvas ?? true,
        attachments: props.attachments ?? ATTACHMENTS,
      }),
    { initialProps: initial },
  );

describe('useInlineHtmlWidgets', () => {
  it('returns the widgets in order and leaves the rest in the tray, in order', () => {
    const { result } = renderWidgets();

    expect(result.current.widgets).toEqual([widgetA, widgetB]);
    expect(result.current.bubbleAttachments).toEqual([pdf, plainHtml]);
  });

  it('returns no widgets and the same attachments array when the flag is off', () => {
    const { result } = renderWidgets({ isFeatureOn: false });

    expect(result.current.widgets).toEqual([]);
    expect(result.current.bubbleAttachments).toBe(ATTACHMENTS);
  });

  it('returns no widgets while the message is streaming and shows them once it finishes', () => {
    const { result, rerender } = renderWidgets({ isStreaming: true });

    expect(result.current.widgets).toEqual([]);
    expect(result.current.bubbleAttachments).toBe(ATTACHMENTS);

    rerender({ isStreaming: false });

    expect(result.current.widgets).toEqual([widgetA, widgetB]);
  });

  it('never makes a widget of a user message attachment', () => {
    const { result } = renderWidgets({ role: MessageRole.User });

    expect(result.current.widgets).toEqual([]);
    expect(result.current.bubbleAttachments).toBe(ATTACHMENTS);
  });

  it('returns no widgets when the host cannot open the canvas', () => {
    const { result } = renderWidgets({ canOpenInCanvas: false });

    expect(result.current.widgets).toEqual([]);
    expect(result.current.bubbleAttachments).toBe(ATTACHMENTS);
  });

  it('puts an attachment back in the tray, in place, once its widget is unavailable', () => {
    const { result } = renderWidgets();

    act(() => result.current.handleWidgetUnavailable('a'));

    expect(result.current.widgets).toEqual([widgetB]);
    expect(result.current.bubbleAttachments).toEqual([widgetA, pdf, plainHtml]);
  });

  it('keeps the unavailable state when the same attachments arrive again', () => {
    const { result, rerender } = renderWidgets();
    act(() => result.current.handleWidgetUnavailable('a'));

    rerender({ attachments: [...ATTACHMENTS] });

    expect(result.current.widgets).toEqual([widgetB]);
  });

  it('keeps its outputs stable across re-renders with the same inputs', () => {
    const { result, rerender } = renderWidgets();
    const { widgets, bubbleAttachments, handleWidgetUnavailable } =
      result.current;

    rerender({});

    expect(result.current.widgets).toBe(widgets);
    expect(result.current.bubbleAttachments).toBe(bubbleAttachments);
    expect(result.current.handleWidgetUnavailable).toBe(
      handleWidgetUnavailable,
    );
  });
});
