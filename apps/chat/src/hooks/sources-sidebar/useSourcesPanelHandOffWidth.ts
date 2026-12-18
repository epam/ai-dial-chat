import { useState } from 'react';
import { readSourcesPanelWidth } from './useSourcesPanelWidth';

interface OpenState {
  isCanvasOpen: boolean;
  isSourcesPanelOpen: boolean;
}

/**
 * Returns the width the user last resized the sources panel to while the
 * canvas that replaced it stays open, and `undefined` once the canvas opened
 * with the panel closed or the user never resized the panel ([#10361](https://github.com/epam/ai-dial-chat/issues/10361)).
 *
 * The canvas and the sources panel replace each other: opening a canvas from
 * the panel closes the panel in the same update, or, for a caller that opens
 * the canvas directly, one effect later. Either way the panel is open in the
 * render before the canvas opens or in the one that opens it, so the hand-off
 * is decided on the canvas's opening edge and kept until it opens again.
 */
export const useSourcesPanelHandOffWidth = (
  isCanvasOpen: boolean,
  isSourcesPanelOpen: boolean,
): number | undefined => {
  const [previous, setPrevious] = useState<OpenState>({
    isCanvasOpen,
    isSourcesPanelOpen,
  });
  const [handOffWidth, setHandOffWidth] = useState<number | undefined>(
    undefined,
  );

  if (
    previous.isCanvasOpen !== isCanvasOpen ||
    previous.isSourcesPanelOpen !== isSourcesPanelOpen
  ) {
    setPrevious({ isCanvasOpen, isSourcesPanelOpen });
    if (isCanvasOpen && !previous.isCanvasOpen) {
      setHandOffWidth(
        previous.isSourcesPanelOpen || isSourcesPanelOpen
          ? readSourcesPanelWidth()
          : undefined,
      );
    }
  }

  return handOffWidth;
};
