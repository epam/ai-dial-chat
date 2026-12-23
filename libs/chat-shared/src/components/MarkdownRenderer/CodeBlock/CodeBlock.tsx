import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  GhostIconButton,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import { IconCheck, IconCopy, IconDownload } from '@tabler/icons-react';
import { lazy, type FC, memo, type ReactNode, Suspense, useMemo } from 'react';
import { CHAT_SHARED_CLASS } from '../../../constants/public-class-names';
import { useCodeCopy } from '../../../hooks/useCodeCopy';
import { CodeBlockTheme } from '../../../types/code-editor';
import { buildCssVars } from '../../../utils/build-css-vars';
import {
  downloadTextFile,
  getFileExtensionForLanguage,
} from '../../../utils/file-download';
import { mergeClasses } from '../../../utils/merge-class';
import { isSyntaxHighlightingAllowed } from '../../../utils/syntax-highlighting';
import styles from './CodeBlock.module.scss';
import { restrainedSyntaxTheme } from './syntax-theme';

/** CSS custom-property overrides for the `MarkdownCodeBlock` component. */
export interface MarkdownCodeBlockColors {
  /** Container background color. */
  background?: string;
  /** Container/header border color. */
  border?: string;
  /** Header background color. */
  headerBackground?: string;
  /** Language label text color. */
  language?: string;
  /** Copy button icon color once copied. */
  copied?: string;
  /** Scrollbar thumb/track color. */
  scrollbar?: string;
}

/** Props for {@link MarkdownCodeBlock}. */
export interface MarkdownCodeBlockProps {
  /** Detected language from the fenced code block. Empty string for language-less blocks. */
  language: string;
  /** Raw code value with trailing newline stripped. */
  value: string;
  /** When true, the copy button is hidden (streaming in progress). */
  isStreaming?: boolean;
  /** Color theme for syntax highlighting. Defaults to `'dark'`. */
  theme?: CodeBlockTheme;
  /** Accessible label for the copy button. Defaults to `'Copy code'`. */
  copyLabel?: string;
  /** Message announced through the block's polite kit `LiveRegion` after a copy completes. The copy button's own accessible name stays `copyLabel`. Defaults to `'Copied!'`. */
  copiedLabel?: string;
  /** Accessible label for the download button. Defaults to `'Download code'`. */
  downloadLabel?: string;
  /** Accessible label for the scrollable code region. Defaults to `'Scrollable code'`. */
  scrollRegionAriaLabel?: string;
  /** When true, hides the download button while still showing copy. Defaults to `false`. */
  hideDownload?: boolean;
  /** Extra classes applied to the outer container element. */
  containerClassName?: string;
  /** Extra classes applied to the sticky header bar. */
  headerClassName?: string;
  /** Typography class for the code text — the `<code>` element, plus the highlighted `<pre>` when a language is detected. Defaults to `'dial-code-text'`. */
  codeClassName?: string;
  /** Whether the code keeps its own top padding below the header; `false` starts it right under the header. Defaults to `true`. */
  hasContentTopPadding?: boolean;
  /** CSS class applied to the language label in the header. Defaults to `'dial-tiny-lead-semi-text'` plus the module's `.languageLabel` class (`--text-secondary`). */
  languageLabelClassName?: string;
  /** Header text shown in place of `language`, for blocks whose highlighting id is not the name to display (e.g. `bash` highlighted, `cURL` shown). Defaults to the `language` value. */
  title?: string;
  /** Custom content rendered in the header in place of the plain label, e.g. a language/endpoint select. Defaults to the plain label text. */
  titleSlot?: ReactNode;
  /** Color overrides applied as CSS custom properties. */
  colors?: MarkdownCodeBlockColors;
}

const syntaxTheme = {
  dark: restrainedSyntaxTheme,
  light: restrainedSyntaxTheme,
};

/**
 * Loads the Prism syntax-highlighting engine only the first time a language-tagged
 * code block actually renders, keeping `react-syntax-highlighter` out of the
 * initial bundle for plain-text conversations and language-less code blocks.
 */
const LazySyntaxHighlighter = lazy(async () => {
  const { Prism } = await import('react-syntax-highlighter');
  return { default: Prism };
});

/** Renders a fenced or multi-line code block with syntax highlighting and a copy button. */
export const MarkdownCodeBlock: FC<MarkdownCodeBlockProps> = memo(
  ({
    language,
    value,
    isStreaming,
    theme = CodeBlockTheme.Dark,
    copyLabel = 'Copy code',
    copiedLabel = 'Copied!',
    downloadLabel = 'Download code',
    scrollRegionAriaLabel = 'Scrollable code',
    hideDownload = false,
    hasContentTopPadding = true,
    containerClassName,
    headerClassName,
    codeClassName = 'dial-code-text',
    languageLabelClassName = 'dial-tiny-lead-semi-text',
    title,
    titleSlot,
    colors,
  }) => {
    const { isCopied, copy } = useCodeCopy(value);
    const canHighlight = useMemo(
      () => isSyntaxHighlightingAllowed(value),
      [value],
    );
    const isLightTheme = theme === CodeBlockTheme.Light;
    const handleDownload = () => {
      downloadTextFile(value, `code.${getFileExtensionForLanguage(language)}`);
    };
    /*
     * Rendered for language-less or oversized blocks, and as the Suspense
     * fallback while the syntax-highlighting engine loads.
     */
    const plainCode = (
      <pre className={hasContentTopPadding ? 'p-4' : 'px-4 pt-0 pb-4'}>
        <code className={mergeClasses('whitespace-pre', codeClassName)}>
          {value}
        </code>
      </pre>
    );
    const cssVars = buildCssVars({
      '--cm-code-block-bg': colors?.background,
      '--cm-code-block-border': colors?.border,
      '--cm-code-block-header-bg': colors?.headerBackground,
      '--cm-code-block-language': colors?.language,
      '--cm-code-block-copied': colors?.copied,
      '--cm-code-block-scrollbar': colors?.scrollbar,
    });

    return (
      <div
        style={cssVars}
        className={mergeClasses(
          'my-4 max-w-full overflow-clip rounded-xl border',
          styles.container,
          isLightTheme && styles.containerLight,
          containerClassName,
          CHAT_SHARED_CLASS.codeBlock,
        )}
      >
        <div
          className={mergeClasses(
            'sticky top-0 z-10 flex min-h-10 items-center justify-between px-4',
            titleSlot != null ? 'py-0' : 'py-2',
            styles.header,
            headerClassName,
            CHAT_SHARED_CLASS.codeBlockHeader,
          )}
        >
          {titleSlot ?? (
            <span
              className={mergeClasses(
                styles.languageLabel,
                languageLabelClassName,
              )}
            >
              {title ?? language}
            </span>
          )}
          {!isStreaming && (
            <div className="flex items-center gap-1">
              {!hideDownload && (
                <GhostIconButton
                  icon={
                    <IconDownload
                      size={DIAL_ICON_SIZE.SM}
                      stroke={DIAL_KIT_ICON_STROKE}
                    />
                  }
                  aria-label={downloadLabel}
                  size={ElementSize.Small}
                  onClick={handleDownload}
                />
              )}
              <GhostIconButton
                icon={
                  isCopied ? (
                    <IconCheck
                      size={DIAL_ICON_SIZE.SM}
                      className={styles.copiedIcon}
                      aria-hidden
                      stroke={DIAL_KIT_ICON_STROKE}
                    />
                  ) : (
                    <IconCopy
                      size={DIAL_ICON_SIZE.SM}
                      aria-hidden
                      stroke={DIAL_KIT_ICON_STROKE}
                    />
                  )
                }
                aria-label={copyLabel}
                size={ElementSize.Small}
                onClick={copy}
              />
            </div>
          )}
        </div>
        <div
          className={mergeClasses(
            styles.scrollContainer,
            'max-h-[60vh] overflow-auto',
          )}
          dir="ltr"
          /*
           * Code scrolls on both axes, so the region is always a named tab
           * stop: a keyboard user can scroll it with the arrow keys.
           */
          role="region"
          aria-label={scrollRegionAriaLabel}
          tabIndex={0}
        >
          {language && canHighlight ? (
            <Suspense fallback={plainCode}>
              <LazySyntaxHighlighter
                language={language}
                style={syntaxTheme[theme] ?? restrainedSyntaxTheme}
                customStyle={{
                  margin: 0,
                  borderRadius: 0,
                  background: 'transparent',
                  padding: hasContentTopPadding ? '14px 16px' : '0 16px 14px',
                }}
                className={codeClassName}
                codeTagProps={{ className: codeClassName }}
              >
                {value}
              </LazySyntaxHighlighter>
            </Suspense>
          ) : (
            plainCode
          )}
        </div>
        {/*
         * Copy success leaves no persistent visible text, so it is announced
         * here; the button keeps its stable `copyLabel` accessible name.
         */}
        <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
          {isCopied ? copiedLabel : ''}
        </LiveRegion>
      </div>
    );
  },
);
