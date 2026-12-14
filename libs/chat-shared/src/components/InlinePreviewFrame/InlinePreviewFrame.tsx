import {
  DIAL_KIT_ICON_STROKE,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type CSSProperties, type FC, type ReactNode, memo } from 'react';
import { buildCssVars } from '../../utils/build-css-vars';
import { mergeClasses } from '../../utils/merge-class';
import styles from './InlinePreviewFrame.module.scss';

/** Color overrides for `InlinePreviewFrame`, applied as `--ipf-*` CSS custom properties. */
export interface InlinePreviewFrameColors {
  /** Background of the card. Defaults to `--bg-layer-raised`. */
  background?: string;
  /** Border color of the card. Defaults to `--stroke-tertiary`. */
  border?: string;
  /** Color of the divider under the header. Defaults to `--stroke-tertiary`. */
  headerBorder?: string;
  /** Text color of the header title. Defaults to `--text-primary`. */
  titleText?: string;
  /** Text color of the "opened in canvas" placeholder. Defaults to `--text-secondary`. */
  placeholderText?: string;
  /** Color of the error icon. Defaults to `--text-error`. */
  errorIcon?: string;
  /** Text color of the error message. Defaults to `--text-primary`. */
  errorText?: string;
}

/** Strings drawn or announced by `InlinePreviewFrame`. */
export interface InlinePreviewFrameLabels {
  /** Accessible name of the header's actions group. Defaults to `'Actions'`. */
  actionsLabel?: string;
  /** Message shown (and announced) in place of the content while it is open in the canvas. Defaults to `'Opened in canvas'`. */
  openedInCanvasLabel?: string;
  /** Message shown (and announced) when `isError` is `true`. Defaults to `'Failed to load'`. */
  errorLabel?: string;
  /** Message announced (not drawn) while `isLoading` is `true`. Defaults to `'Loading'`. */
  loadingLabel?: string;
}

/** Props for the `InlinePreviewFrame` component. */
export interface InlinePreviewFrameProps {
  /** Header title. The header shows no title when omitted or blank. */
  title?: string;
  /** Controls rendered in the header's actions toolbar, for example icon buttons. */
  actions?: ReactNode;
  /** Body content, rendered unless the frame is showing the opened-in-canvas placeholder. */
  children?: ReactNode;
  /** Replaces the body with the opened-in-canvas placeholder, keeping the header actions. Defaults to `false`. */
  isOpenedInCanvas?: boolean;
  /** Shows the error message in the body and announces it. Ignored while `isOpenedInCanvas` is `true`. Defaults to `false`. */
  isError?: boolean;
  /** Announces `labels.loadingLabel` through the live region while `true`; the caller draws the loading placeholder as `children`. Ignored while `isOpenedInCanvas` or `isError` is `true`. Defaults to `false`. */
  isLoading?: boolean;
  /** Draws the frame without its border, rounded corners, background and header divider. Defaults to `false`. */
  isBorderless?: boolean;
  /** Strings drawn or announced by the frame, each with an English default. */
  labels?: InlinePreviewFrameLabels;
  /** Color overrides applied as `--ipf-*` CSS custom properties. */
  colors?: InlinePreviewFrameColors;
  /** CSS class applied to the header title. Defaults to `'dial-small-semi-text'`. */
  titleClassName?: string;
  /** CSS class applied to the opened-in-canvas and error messages. Defaults to `'dial-body-text'`. */
  messageClassName?: string;
  /** Extra class on the root card, for a consumer that styles it or maps its own variables onto `--ipf-*`. */
  className?: string;
  /** Extra class on the header strip. */
  headerClassName?: string;
  /** Extra class on the body, for example a minimum height. */
  bodyClassName?: string;
  /** Extra inline style on the root card, for a consumer that sets its own CSS variables. */
  style?: CSSProperties;
  /** Extra inline style on the body, for example a fixed height. */
  bodyStyle?: CSSProperties;
}

const InlinePreviewFrameBase: FC<InlinePreviewFrameProps> = ({
  title,
  actions,
  children,
  isOpenedInCanvas = false,
  isError = false,
  isLoading = false,
  isBorderless = false,
  labels,
  colors,
  titleClassName = 'dial-small-semi-text',
  messageClassName = 'dial-body-text',
  className,
  headerClassName,
  bodyClassName,
  style,
  bodyStyle,
}) => {
  const {
    actionsLabel = 'Actions',
    openedInCanvasLabel = 'Opened in canvas',
    errorLabel = 'Failed to load',
    loadingLabel = 'Loading',
  } = labels ?? {};
  const displayTitle = title?.trim() ?? '';
  const isTitleShown = displayTitle !== '';
  const isErrorShown = isError && !isOpenedInCanvas;

  let statusText = '';
  if (isOpenedInCanvas) statusText = openedInCanvasLabel;
  else if (isErrorShown) statusText = errorLabel;
  else if (isLoading) statusText = loadingLabel;

  const cssVars = buildCssVars({
    '--ipf-bg': colors?.background,
    '--ipf-border': colors?.border,
    '--ipf-header-border': colors?.headerBorder,
    '--ipf-title-text': colors?.titleText,
    '--ipf-placeholder-text': colors?.placeholderText,
    '--ipf-error-icon': colors?.errorIcon,
    '--ipf-error-text': colors?.errorText,
  });

  return (
    <div
      className={mergeClasses(
        'flex w-full min-w-0 flex-col overflow-hidden',
        !isBorderless && ['rounded-xl border', styles.frame],
        className,
      )}
      style={{ ...cssVars, ...style }}
    >
      <div
        className={mergeClasses(
          'flex min-h-10 items-center gap-2 py-2',
          isTitleShown ? 'justify-between' : 'justify-end',
          !isBorderless && ['border-b px-4', styles.header],
          headerClassName,
        )}
      >
        {isTitleShown && (
          <span
            className={mergeClasses(
              'min-w-0 truncate',
              titleClassName,
              styles.title,
            )}
          >
            {displayTitle}
          </span>
        )}
        <div
          role="toolbar"
          aria-label={actionsLabel}
          className="flex shrink-0 items-center gap-1"
        >
          {actions}
        </div>
      </div>
      <div
        className={mergeClasses('relative w-full', bodyClassName)}
        style={bodyStyle}
      >
        {/* Always mounted so the polite region exists before the canvas opens or the load fails. */}
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {statusText}
        </LiveRegion>
        {isOpenedInCanvas ? (
          <div
            aria-hidden
            className="absolute inset-0 flex items-center justify-center p-4"
          >
            <span
              className={mergeClasses(
                messageClassName,
                'text-center',
                styles.placeholderText,
              )}
            >
              {openedInCanvasLabel}
            </span>
          </div>
        ) : (
          <>
            {isErrorShown && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4">
                <IconAlertTriangle
                  size={40}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                  className={styles.errorIcon}
                />
                <p
                  aria-hidden
                  className={mergeClasses(
                    messageClassName,
                    'text-center',
                    styles.errorText,
                  )}
                >
                  {errorLabel}
                </p>
              </div>
            )}
            {children}
          </>
        )}
      </div>
    </div>
  );
};

/** Chrome of an inline message preview: a card with an optional title, a toolbar of caller-supplied actions and a body for content, an opened-in-canvas placeholder or an error. */
export const InlinePreviewFrame = memo(InlinePreviewFrameBase);
