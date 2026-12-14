import { type FC, memo, useEffect, useRef } from 'react';
import { useLoadedHtml } from '../../hooks/useLoadedHtml/useLoadedHtml';
import { HtmlLoadStatus } from '../../types/attachment-canvas';
import {
  type HtmlInlinePreviewProps,
  HtmlInlinePreviewView,
} from './HtmlInlinePreviewView';

const HtmlInlinePreviewBase: FC<HtmlInlinePreviewProps> = ({
  loadHtml,
  loadKey,
  onUnavailable,
  ...viewProps
}) => {
  const { status, html } = useLoadedHtml(loadHtml, loadKey);
  const onUnavailableRef = useRef(onUnavailable);
  useEffect(() => {
    onUnavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  useEffect(() => {
    if (status === HtmlLoadStatus.Unavailable) onUnavailableRef.current?.();
  }, [status]);

  if (status === HtmlLoadStatus.Unavailable) return null;
  return <HtmlInlinePreviewView {...viewProps} status={status} html={html} />;
};

/** Renders a message's HTML attachment inline: a framed, sandboxed iframe sized to its content, with open-in-canvas and download actions. */
export const HtmlInlinePreview = memo(HtmlInlinePreviewBase);
