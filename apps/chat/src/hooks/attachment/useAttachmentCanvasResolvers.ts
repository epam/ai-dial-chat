import type {
  UseOpenAttachmentCanvasOptions,
  UseOpenAttachmentCanvasResolvers,
} from '@epam/ai-dial-attachment-canvas';
import {
  hasAttachmentTextSource,
  referenceAttachmentToPdfCanvasContent,
  resolveCodeCanvasContent,
  resolveHtmlCanvasContent,
  resolveImageCanvasContent,
  resolveJsonCanvasContent,
  resolveMarkdownCanvasContent,
  resolveOoxmlCanvasContent,
  resolvePdfCanvasContent,
  resolveTextCanvasContent,
  resolveVisualizerCanvasContent,
} from '@epam/ai-dial-chat-hooks/file-manager-canvas';
import type { ColorScheme } from '@epam/ai-dial-chat-hooks/utils';
import { useMarkdownImagePolicy } from '@epam/ai-dial-chat-shared';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSourcesSidebar } from '../../context/SourcesSidebarContext';
import { useTheme } from '../../context/ThemeContext';
import {
  attachmentCanvasUrlResolvers,
  isCanvasImageUrlAllowed,
} from '../../utils/attachment-display-resolvers';
import { toVisualizerColorScheme } from '../../utils/color-scheme';
import { resolveDialUrl } from '../../utils/dial-file';
import { useCustomVisualizers } from './useCustomVisualizers';

/*
 * Every resolver wraps the shared content resolver with the app's injected
 * DIAL-URL resolution (`attachmentCanvasUrlResolvers`). Only the visualizer
 * resolver depends on render state (the colour scheme), so the rest is built
 * once at module scope.
 */
const baseResolvers: Omit<
  UseOpenAttachmentCanvasResolvers,
  'resolveVisualizerContent' | 'resolveImageContent'
> = {
  resolveTextContent: (attachment) =>
    resolveTextCanvasContent(attachment, attachmentCanvasUrlResolvers),
  resolveMarkdownContent: (attachment) =>
    resolveMarkdownCanvasContent(attachment, attachmentCanvasUrlResolvers),
  resolveCodeContent: (attachment, language) =>
    resolveCodeCanvasContent(
      attachment,
      attachmentCanvasUrlResolvers,
      language,
    ),
  resolveHtmlContent: (attachment) =>
    resolveHtmlCanvasContent(attachment, attachmentCanvasUrlResolvers),
  resolvePdfContent: (attachment) =>
    resolvePdfCanvasContent(attachment, attachmentCanvasUrlResolvers),
  resolveOoxmlContent: (attachment, format) =>
    resolveOoxmlCanvasContent(attachment, attachmentCanvasUrlResolvers, format),
  resolveJsonContent: (attachment) =>
    resolveJsonCanvasContent(attachment, attachmentCanvasUrlResolvers),
  /*
   * `referenceAttachmentToPdfCanvasContent` takes an `AttachmentResource`
   * (type/url/title), not a `DisplayAttachment` — the hook only calls this
   * resolver when `attachment.referenceUrl` is set, so the reference URL
   * (not `attachment.url`, which is null in that branch) is what gets
   * checked for a PDF page reference.
   */
  resolveReferencePdfContent: (attachment) =>
    referenceAttachmentToPdfCanvasContent(
      {
        type: attachment.contentType,
        url: attachment.referenceUrl ?? '',
        title: attachment.name,
      },
      attachmentCanvasUrlResolvers,
    ),
  resolveContentUrl: resolveDialUrl,
  hasTextSource: (attachment) =>
    hasAttachmentTextSource(attachment, attachmentCanvasUrlResolvers),
};

/*
 * Before the theme catalog arrives a custom theme's scheme is only guessed
 * from its ID, and the canvas frame reads its payload once, after the
 * handshake. Returns a function that resolves with the scheme once the
 * catalog has settled (or failed to load).
 */
const useThemeCatalogWaiter = (): (() => Promise<ColorScheme>) => {
  const { colorScheme, isLoading } = useTheme();
  const stateRef = useRef({ colorScheme, isLoading });
  const waitersRef = useRef<((scheme: ColorScheme) => void)[]>([]);

  useEffect(() => {
    stateRef.current = { colorScheme, isLoading };
    if (isLoading) return;
    waitersRef.current.splice(0).forEach((resolve) => resolve(colorScheme));
  }, [colorScheme, isLoading]);

  return useCallback(() => {
    const { colorScheme: scheme, isLoading: isPending } = stateRef.current;
    if (!isPending) return Promise.resolve(scheme);
    return new Promise<ColorScheme>((resolve) => {
      waitersRef.current.push(resolve);
    });
  }, []);
};

/**
 * Bundles the resolver and options parameters
 * `@epam/ai-dial-attachment-canvas`'s `useOpenAttachmentCanvas` needs, wiring
 * the app's content resolvers, the custom-visualizer registry, the active
 * theme, and the panel-coordination callback so every call site supplies the
 * exact same seam.
 */
export const useAttachmentCanvasResolvers = (): {
  resolvers: UseOpenAttachmentCanvasResolvers;
  options: UseOpenAttachmentCanvasOptions;
} => {
  /*
   * The canvas takes the sources panel's place at the end edge; the navigation
   * sidebar is left as the user set it.
   */
  const { handleClose: onBeforeOpen } = useSourcesSidebar();
  const customVisualizers = useCustomVisualizers();
  const {
    currentTheme: themeId,
    colorScheme,
    isLoading: isThemeLoading,
  } = useTheme();
  const waitForThemeCatalog = useThemeCatalogWaiter();
  const { isImageAllowed } = useMarkdownImagePolicy();

  /*
   * Rebuilt only when the scheme changes or the catalog settles: a new
   * resolvers identity makes the canvas reload its content.
   */
  const resolvers = useMemo<UseOpenAttachmentCanvasResolvers>(
    () => ({
      ...baseResolvers,
      /* The final image URL is checked again here, so a stale or alternate field never reaches the canvas. */
      resolveImageContent: (attachment) => {
        if (attachment.isPreviewBlocked === true) return null;
        const content = resolveImageCanvasContent(
          attachment,
          attachmentCanvasUrlResolvers,
        );
        if (content == null) return null;
        return isCanvasImageUrlAllowed(content.url, isImageAllowed)
          ? content
          : null;
      },
      /*
       * The app resolver's `themeId` is required; the lib's contract allows
       * it to be omitted, so a missing theme falls back to an empty string.
       * The scheme is the app's own, so a visualizer that does not know a
       * custom theme id can still match it.
       */
      resolveVisualizerContent: async (
        attachment,
        visualizer,
        visualizerThemeId,
      ) =>
        resolveVisualizerCanvasContent(
          attachment,
          attachmentCanvasUrlResolvers,
          visualizer,
          visualizerThemeId ?? '',
          toVisualizerColorScheme(
            isThemeLoading ? await waitForThemeCatalog() : colorScheme,
          ),
        ),
    }),
    [colorScheme, isThemeLoading, waitForThemeCatalog, isImageAllowed],
  );

  return useMemo(
    () => ({
      resolvers,
      options: { customVisualizers, themeId, onBeforeOpen },
    }),
    [resolvers, customVisualizers, themeId, onBeforeOpen],
  );
};
