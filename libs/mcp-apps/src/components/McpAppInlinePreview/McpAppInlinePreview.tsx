import type { McpAppDisplayMode } from '@epam/ai-dial-attachment-canvas';
import {
  buildCssVars,
  InlinePreviewFrame,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  GhostIconButton,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import { IconArrowsMaximize, IconRefresh } from '@tabler/icons-react';
import {
  FC,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { MCP_APPS_CLASS } from '../../constants/public-class-names';
import { useMcpAppInlinePreview } from '../../hooks/useMcpAppInlinePreview/useMcpAppInlinePreview';
import {
  McpAppInlinePreviewStatus,
  type McpAppHostAdapter,
  type McpAppInlinePreviewColors,
  type McpAppInlinePreviewTypography,
  type McpAppResponseCache,
  type McpAppToolCallSeed,
  type McpAppToolRef,
} from '../../models/mcp-apps';
import { RendererLoadBoundary } from '../RendererLoadBoundary/RendererLoadBoundary';
import styles from './McpAppInlinePreview.module.scss';

/*
 * The renderer pulls in `@mcp-ui/client`, the MCP SDK and `zod`, which only a
 * message with an MCP App needs. It comes from its own subpath: the host's
 * entry already imports the package root statically, so an `import()` of the
 * root would split nothing off.
 */
const loadMcpAppCanvasRenderer = async () => {
  const module =
    await import('@epam/ai-dial-attachment-canvas/mcp-app-renderer');
  return { default: module.McpAppCanvasRenderer };
};

/*
 * A `lazy()` reference keeps a rejected import forever, so a reload needs a
 * new one; the preview creates it per load attempt, as `AttachmentCanvasBody`
 * does for its own renderers.
 */
const createMcpAppCanvasRenderer = () => lazy(loadMcpAppCanvasRenderer);

/** Props for the `McpAppInlinePreview` component. */
export interface McpAppInlinePreviewProps {
  /** Matched MCP App tool to preview. */
  match: McpAppToolRef;
  /** Original tool call's arguments/result, seeding the mounted app's initial state. */
  toolCall?: McpAppToolCallSeed;
  /** Shared cache (with a full-width canvas) so switching to it for this message reuses this preview's fetch instead of repeating it. */
  cache: McpAppResponseCache;
  /** This message's cache key (e.g. `mcpAppCanvasKey(index)`). */
  cacheKey: string;
  /** Host-supplied dependencies — display context, sandbox URL, and the resource-fetch/tool-call functions. */
  hostAdapter: McpAppHostAdapter;
  /** Called when the user activates the expand-to-canvas button. */
  onExpand: () => void;
  /** Accessible label for the expand-to-canvas button. */
  expandAriaLabel: string;
  /** Accessible label for the reload button. */
  reloadAriaLabel: string;
  /** Accessible name for the header's actions group. Defaults to `'MCP app actions'`. */
  actionsGroupAriaLabel?: string;
  /** Message shown when the resource fails to load or the app fails to initialize. */
  loadErrorLabel: string;
  /** Accessible label of the spinner shown while the app loads. Defaults to `'Loading app'`. */
  loadingAriaLabel?: string;
  /**
   * Called with the error when the renderer fails to load or throws while
   * rendering, so the host can log it; the preview then shows
   * `loadErrorLabel`.
   */
  onRendererError?: (error: Error) => void;
  /**
   * Whether this message's MCP App is currently open in the full-width
   * canvas. When `true`, the header's actions stay but the body shows
   * `openedInCanvasLabel` centered instead of mounting the app — only one
   * live app instance exists at a time.
   */
  isOpenedInCanvas?: boolean;
  /** Message shown centered in the body when `isOpenedInCanvas` is `true`. */
  openedInCanvasLabel: string;
  /** Color overrides applied as CSS custom properties on the preview's root. */
  colors?: McpAppInlinePreviewColors;
  /** Typography class overrides; each field has a kit scale default. */
  typography?: McpAppInlinePreviewTypography;
}

/** Compact, always-visible header+frame preview of a message's matched MCP App — see `McpAppInlinePreviewProps` and the mcp-app-trigger openspec. */
const McpAppInlinePreviewBase: FC<McpAppInlinePreviewProps> = ({
  match,
  toolCall,
  cache,
  cacheKey,
  hostAdapter,
  onExpand,
  expandAriaLabel,
  reloadAriaLabel,
  actionsGroupAriaLabel = 'MCP app actions',
  loadErrorLabel,
  loadingAriaLabel = 'Loading app',
  onRendererError,
  isOpenedInCanvas = false,
  openedInCanvasLabel,
  colors,
  typography,
}) => {
  const { messageClassName = 'dial-body-text' } = typography ?? {};

  /* Maps an app's `ui/request-display-mode` to `onExpand` for 'fullscreen' — see mcp-app-trigger spec.md. */
  const handleRequestDisplayMode = useCallback(
    (mode: McpAppDisplayMode): McpAppDisplayMode => {
      if (mode === 'fullscreen') {
        onExpand();
        return 'fullscreen';
      }
      return 'inline';
    },
    [onExpand],
  );

  const cssVars = useMemo(
    () =>
      buildCssVars({
        '--mcpapp-preview-bg': colors?.previewBackground,
        '--mcpapp-preview-border': colors?.previewBorder,
        '--mcpapp-preview-header-border': colors?.previewHeaderBorder,
        '--mcpapp-placeholder-text': colors?.placeholderText,
        '--mcpapp-error-icon': colors?.errorIcon,
        '--mcpapp-error-text': colors?.errorText,
      }),
    [
      colors?.previewBackground,
      colors?.previewBorder,
      colors?.previewHeaderBorder,
      colors?.placeholderText,
      colors?.errorIcon,
      colors?.errorText,
    ],
  );
  const labels = useMemo(
    () => ({
      actionsLabel: actionsGroupAriaLabel,
      openedInCanvasLabel,
      errorLabel: loadErrorLabel,
    }),
    [actionsGroupAriaLabel, openedInCanvasLabel, loadErrorLabel],
  );

  const { status, content, reload, attemptId } = useMcpAppInlinePreview(
    match,
    toolCall,
    cache,
    cacheKey,
    hostAdapter,
    handleRequestDisplayMode,
  );

  /* Starts the renderer download while the resource is still being fetched. */
  useEffect(() => {
    loadMcpAppCanvasRenderer().catch(() => undefined);
  }, []);

  const McpAppCanvasRenderer = useMemo(createMcpAppCanvasRenderer, [attemptId]);
  /* The attempt whose renderer failed to load; a reload starts a new one. */
  const [failedRendererAttempt, setFailedRendererAttempt] = useState<
    number | undefined
  >(undefined);
  const isRendererFailed = failedRendererAttempt === attemptId;
  const handleRendererError = useCallback(
    (error: Error) => {
      setFailedRendererAttempt(attemptId);
      onRendererError?.(error);
    },
    [attemptId, onRendererError],
  );

  if (status === McpAppInlinePreviewStatus.Unavailable) {
    return null;
  }

  const isError =
    status === McpAppInlinePreviewStatus.Error || isRendererFailed;

  const spinner = (
    <div className="absolute inset-0 flex items-center justify-center">
      <Spinner ariaLabel={loadingAriaLabel} />
    </div>
  );

  return (
    <InlinePreviewFrame
      className={mergeClasses(styles.preview, MCP_APPS_CLASS.preview)}
      headerClassName={MCP_APPS_CLASS.previewHeader}
      bodyClassName="min-h-[100px]"
      style={cssVars}
      labels={labels}
      messageClassName={messageClassName}
      isOpenedInCanvas={isOpenedInCanvas}
      isError={isError}
      actions={
        <>
          <GhostIconButton
            icon={
              <IconRefresh
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            }
            aria-label={reloadAriaLabel}
            size={ElementSize.Small}
            onClick={reload}
          />
          <GhostIconButton
            icon={
              <IconArrowsMaximize
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            }
            aria-label={expandAriaLabel}
            size={ElementSize.Small}
            onClick={onExpand}
          />
        </>
      }
    >
      {status === McpAppInlinePreviewStatus.Loading && spinner}
      {status === McpAppInlinePreviewStatus.Ready &&
        content &&
        !isRendererFailed && (
          /* Remounts on reload so a prior error doesn't stick — see `openspec/changes/archive/2026-09-30-mcp-apps-support/design.md` D23. */
          <RendererLoadBoundary key={attemptId} onError={handleRendererError}>
            <Suspense fallback={spinner}>
              <McpAppCanvasRenderer
                content={content}
                errorLabel={loadErrorLabel}
              />
            </Suspense>
          </RendererLoadBoundary>
        )}
    </InlinePreviewFrame>
  );
};

/** Renders a compact, always-visible preview of a message's matched MCP App — see `McpAppInlinePreviewProps`. */
export const McpAppInlinePreview = memo(McpAppInlinePreviewBase);
