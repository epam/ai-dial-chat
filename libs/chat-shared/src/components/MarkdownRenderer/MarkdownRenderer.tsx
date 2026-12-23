import {
  memo,
  useEffect,
  useMemo,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import ReactMarkdown, {
  defaultUrlTransform,
  type Components,
  type Options,
  type UrlTransform,
} from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { useMarkdownImagePolicy } from '../../hooks/useMarkdownImagePolicy';
import { useStreamedMarkdownContent } from '../../hooks/useStreamedMarkdownContent';
import type { MarkdownImagePolicy } from '../../models/markdown-image-policy';
import { CodeBlockTheme } from '../../types/code-editor';
import { MarkdownImageUrlVerdict } from '../../types/markdown-image';
import { buildCssVars } from '../../utils/build-css-vars';
import { preprocessLaTeX } from '../../utils/latex';
import { rehypeRawAsText } from '../../utils/markdown-html';
import { classifyMarkdownImageUrl } from '../../utils/markdown-image-url';
import { mergeClasses } from '../../utils/merge-class';
import { BlockedMarkdownImage } from './BlockedMarkdownImage/BlockedMarkdownImage';
import { MarkdownCodeBlock } from './CodeBlock/CodeBlock';
import { rehypePreserveSpaces } from './markdown-whitespace';
import styles from './MarkdownRenderer.module.scss';
import { MarkdownMathBlock } from './Math/MarkdownMathBlock';
import {
  MarkdownTable,
  type MarkdownTableActionLabels,
  type MarkdownTableClassNames,
} from './Table/MarkdownTable';
import tableStyles from './Table/MarkdownTable.module.scss';
import { MarkdownTaskCheckbox } from './TaskCheckbox/MarkdownTaskCheckbox';
import { ThinkingShimmer } from './ThinkingShimmer';

/** Per-element className overrides passed to {@link MarkdownRenderer}. */
export interface MarkdownRendererClassNames extends MarkdownTableClassNames {
  /** Class on `<h1>`. */
  h1?: string;
  /** Class on `<h2>`. */
  h2?: string;
  /** Class on `<h3>`. */
  h3?: string;
  /** Class on `<h4>`. */
  h4?: string;
  /** Class on `<h5>`. */
  h5?: string;
  /** Class on `<h6>`. */
  h6?: string;
  /** Classes on `<p>` elements. */
  p?: string;
  /** Extra classes on `<ul>` (base: `list-disc ps-[2em]`). */
  ul?: string;
  /** Extra classes on `<ol>` (base: `list-decimal ps-[2em]`). */
  ol?: string;
  /** Typography class for `<strong>`. Defaults to `'dial-body-paragraph-semi-text'` — the semibold step matching the default `p` class. */
  strong?: string;
  /** Typography class for `<em>`. Defaults to `'italic'`. */
  em?: string;
  /** Extra classes on the {@link MarkdownCodeBlock} outer container. */
  codeBlockContainer?: string;
  /** Extra classes on the {@link MarkdownCodeBlock} header bar. */
  codeBlockHeader?: string;
  /** Typography class for the `<code>` element inside a code block. Defaults to `'dial-code-text'`. */
  codeFont?: string;
  /** Extra classes on inline `<code>` (base: `rounded px-1 py-0.5`). */
  codeInline?: string;
  /** Typography class for inline `<code>`. Defaults to `'dial-code-text'`. */
  codeInlineFont?: string;
  /** Extra classes on `<blockquote>` (base uses a logical start border and padding). */
  blockquote?: string;
  /** Extra classes on `<a>` (base uses the accent text color and an offset underline). */
  link?: string;
  /** Extra classes on `<hr>` separators. */
  hr?: string;
  /** Extra classes on deleted text rendered by GFM. */
  del?: string;
  /** Extra classes on `<th>` and `<td>` (base includes borders, spacing, and text wrapping). */
  tableCell?: string;
  /** Extra classes on `<td>` only (applied before `tableCell`, e.g. a body-cell background). */
  tableBodyCell?: string;
  /** Extra classes on `<th>` only (applied alongside `tableCell`). */
  tableHeader?: string;
  /** Typography class for `<th>` cells. Defaults to `'dial-tiny-lead-semi-text'`. Text color is set separately via `colors.tableHeaderText`. */
  tableHeaderFont?: string;
  /** Extra classes on the scrollable wrapper around block (display) LaTeX formulas. */
  mathBlock?: string;
  /** Typography class of the placeholder shown instead of a blocked image. Defaults to `'dial-tiny-text'`. */
  blockedImage?: string;
}

/** Props for {@link MarkdownRenderer}. */
export interface MarkdownRendererProps {
  /** Raw markdown string to render. */
  content: string;
  /** Classes applied to the renderer root. */
  containerClassName?: string;
  /** When true, appended content is revealed gradually for smoother streaming updates. */
  isStreaming?: boolean;
  /** Reveal speed used while `isStreaming` is true. Defaults to 120 characters per second. */
  streamCharactersPerSecond?: number;
  /** Per-element styling classes. Merged with structural base classes inside the component. Defaults to no overrides (`{}`). */
  classNames?: MarkdownRendererClassNames;
  /**
   * Full component overrides merged on top of the built-in map.
   * Use for elements not covered by `classNames`.
   */
  components?: Components;
  /**
   * Rewrites `href` and `src` values before they are rendered. The result is
   * still passed through react-markdown's protocol allowlist, and an image
   * `src` must then be allowed by the nearest `MarkdownImagePolicyProvider`
   * (same-origin only, without one). Hosts use this to map DIAL file ids
   * (`files/{bucket}/{path}`) to download URLs. Defaults to no extra rewrite.
   */
  urlTransform?: (url: string) => string;
  /** Extra rehype plugins, applied after the built-in KaTeX pass. Defaults to none. */
  rehypePlugins?: NonNullable<Options['rehypePlugins']>;
  /** When `false`, raw HTML in `content` renders as literal text instead of being parsed into elements. Defaults to `true`. */
  isRawHtmlEnabled?: boolean;
  /**
   * Label shown with a shimmer animation while `isStreaming` is true and no content has arrived yet.
   * Defaults to `'Thinking'`. Pass a translated string from the consuming app.
   */
  thinkingLabel?: string;
  /** Accessible label for the copy button in code blocks. Defaults to `'Copy code'`. */
  codeBlockCopyLabel?: string;
  /** Accessible label for the copy button after copying. Defaults to `'Copied!'`. */
  codeBlockCopiedLabel?: string;
  /** Accessible label for the download button in code blocks. Defaults to `'Download code'`. */
  codeBlockDownloadLabel?: string;
  /** Syntax highlight color theme for code blocks and tables. Defaults to `'dark'`. */
  codeBlockTheme?: CodeBlockTheme;
  /** Color overrides applied as CSS custom properties. */
  colors?: MarkdownRendererColors;
  /** Localized labels for Markdown table actions. Supplying them enables the action bar. */
  tableActionLabels?: MarkdownTableActionLabels;
  /** Filename used when downloading a Markdown table as CSV. Defaults to `'table.csv'`. */
  tableDownloadFilename?: string;
  tableOnOpenInCanvas?: (markdown: string) => void;
  /** Accessible label for a table's horizontally scrollable region. Defaults to `'Scrollable table'`. */
  tableScrollRegionAriaLabel?: string;
  /** Accessible label for a block formula's horizontally scrollable region. Defaults to `'Scrollable formula'`. */
  mathScrollRegionAriaLabel?: string;
  /** Accessible label for a code block's scrollable region. Defaults to `'Scrollable code'`. */
  codeBlockScrollRegionAriaLabel?: string;
}

/** CSS custom-property overrides for the `MarkdownRenderer` component. */
export interface MarkdownRendererColors {
  /** Primary color of the "thinking" shimmer gradient. */
  thinkingPrimary?: string;
  /** Secondary color of the "thinking" shimmer gradient. */
  thinkingSecondary?: string;
  /** Border color for `<hr>` separators and table cell borders. */
  border?: string;
  /** Border color for the `<blockquote>` start border. Defaults to `--stroke-primary`. */
  blockquoteBorder?: string;
  /** Text color for `<blockquote>` content. Defaults to `--text-secondary`. */
  blockquoteText?: string;
  /** Text color for `<a>` links. Defaults to `--text-accent`. */
  linkText?: string;
  /** Focus-visible outline color for `<a>` links. Defaults to `--stroke-focus`. */
  linkFocus?: string;
  /** Text color for `<th>` table header cells. Defaults to `--text-secondary`. */
  tableHeaderText?: string;
  /** Text color for `<h6>` headings. Defaults to `--text-secondary`. */
  headingSixText?: string;
  /** Background color for inline `<code>` spans. Defaults to `--bg-layer-raised`. */
  inlineCodeBackground?: string;
  /** Text color for inline `<code>` spans. Defaults to `--text-primary`. */
  inlineCodeText?: string;
  /** Scrollbar thumb color of a horizontally scrolling display formula. Defaults to `--stroke-primary`. */
  mathScrollbar?: string;
  /** Focus-visible outline color of a scrollable display formula. Defaults to `--stroke-focus`. */
  mathFocus?: string;
  /** Text and icon color of the placeholder shown instead of a blocked image. Defaults to `--text-primary`. */
  blockedImageText?: string;
}

/**
 * Remark plugins list, shared across all markdown instances: GFM support,
 * soft-break-to-hard-break conversion so single newlines render as visible
 * line breaks, then math-span detection for KaTeX rendering.
 */
const remarkPlugins: Options['remarkPlugins'] = [
  remarkGfm,
  remarkBreaks,
  [remarkMath, { singleDollarTextMath: false }],
];

/**
 * MathML element names produced by `rehypeKatex`'s `output: 'mathml'` mode.
 * `rehype-sanitize`'s default schema doesn't know these tags, so they must be
 * added explicitly or KaTeX output gets stripped.
 * Source: https://developer.mozilla.org/en-US/docs/Web/MathML/Reference/Element
 */
const mathMLTags = [
  'math',
  'maction',
  'annotation',
  'annotation-xml',
  'menclose',
  'merror',
  'mfenced',
  'mfrac',
  'mi',
  'mmultiscripts',
  'mn',
  'mo',
  'mover',
  'mpadded',
  'mphantom',
  'mroot',
  'mrow',
  'ms',
  'semantics',
  'mspace',
  'msqrt',
  'mstyle',
  'msub',
  'msup',
  'msubsup',
  'mtable',
  'mtd',
  'mtext',
  'mtr',
  'munder',
  'munderover',
];

/**
 * Presentation attributes carried by `rehypeKatex`'s MathML output, per tag.
 * `rehype-sanitize` drops every attribute its schema does not list, and the
 * default schema knows no MathML: without these, `display="block"` is stripped
 * from `<math>` and every display formula silently renders as inline math.
 * All of them are layout-only — nothing here can carry script or a URL.
 */
const mathMLAttributes: Record<string, string[]> = {
  math: ['display', 'xmlns'],
  annotation: ['encoding'],
  mfrac: ['linethickness'],
  mi: ['mathvariant'],
  mo: ['fence', 'minsize', 'stretchy'],
  mover: ['accent'],
  mpadded: ['height', 'lspace', 'width'],
  mspace: ['width'],
  mstyle: ['displaystyle', 'mathcolor', 'scriptlevel'],
  mtable: ['columnalign', 'columnspacing', 'rowspacing', 'width'],
  mtd: ['width'],
};

/**
 * Rehype steps that run before the on-demand KaTeX plugin.
 *
 * `rehypeRaw` re-parses raw HTML left as literal text by `remark` (e.g. a
 * model emitting `<br>` for a line break) into real hast elements, so it must
 * run before both `rehypeKatex` and `rehypeSanitize`.
 */
const preKatexRehypePlugins: NonNullable<Options['rehypePlugins']> = [
  rehypeRaw,
];

/*
 * Replaces `rehypeRaw` when raw HTML is disabled: `rehypeSanitize` drops
 * `raw` nodes outright, so they are turned into text before it runs.
 */
const rawAsTextRehypePlugins: NonNullable<Options['rehypePlugins']> = [
  rehypeRawAsText,
];

/**
 * Sanitization step, always the last built-in plugin: it strips anything
 * dangerous the raw HTML pass could have introduced — required whenever raw
 * HTML is allowed through — while letting through the MathML that
 * `rehypeKatex` emits once it has been loaded on demand.
 */
const sanitizeRehypePlugin: NonNullable<Options['rehypePlugins']>[number] = [
  rehypeSanitize,
  {
    ...defaultSchema,
    tagNames: [...(defaultSchema.tagNames ?? []), ...mathMLTags, 'cit'],
    attributes: {
      ...defaultSchema.attributes,
      ...mathMLAttributes,
      code: [...(defaultSchema.attributes?.code ?? []), ['className']],
      /*
       * `dataId`, not `id` — the inline citation tag (`@epam/ai-dial-quotations`'s
       * `useCitationMarkdownComponents`) carries its lookup key as
       * `data-id="…"` specifically because `hast-util-sanitize`'s default
       * `clobber` list rewrites `id`/`name` to `user-content-…` to prevent
       * DOM clobbering — `data-*` attributes are exempt.
       */
      cit: ['dataId'],
      /*
       * No `srcSet`: react-markdown's URL transform never visits it, so a
       * raw-HTML `<picture><source srcset>` would bypass the image policy.
       */
      source: [],
      /*
       * Only KaTeX's own wrapper classes — a class from raw model HTML is
       *   still dropped. `katex` is what marks a formula for MarkdownMathBlock.
       */
      span: [
        ...(defaultSchema.attributes?.span ?? []),
        ['className', 'katex', 'katex-error'],
      ],
    },
  },
];

/** Stable empty plugin list used as the default when no extra plugins are passed. */
const EMPTY_REHYPE_PLUGINS: NonNullable<Options['rehypePlugins']> = [];

/**
 * Cheap heuristic for "this content contains KaTeX math", checked before the heavy
 * KaTeX engine is loaded rather than by parsing the full markdown AST: a literal
 * `$$...$$` block (the form `preprocessLaTeX` normalizes single-dollar math into)
 * or one of the `\(...\)`/`\[...\]` delimiters LLMs commonly emit.
 */
const MATH_DELIMITER_REGEX = /\$\$|\\\(|\\\[/;
const hasMathContent = (text: string): boolean =>
  MATH_DELIMITER_REGEX.test(text);

/** Stable empty classNames object used as the default when no `classNames` prop is passed. */
const EMPTY_CLASS_NAMES: MarkdownRendererClassNames = {};

/*
 * Elements whose `src` the browser fetches as an image. The sanitize schema
 * strips every `source` attribute (`source: []`), so `source` only reaches
 * the transform with a `src` when a host `rehypePlugins` entry adds one after
 * sanitizing; it stays listed so such a plugin cannot bypass the policy.
 */
const IMAGE_SOURCE_TAGS = new Set(['img', 'source']);

/*
 * hast elements whose `src` the policy blanked. react-markdown hands the
 * `img` component the same node object it passed to the URL transform, so the
 * placeholder is shown only for an image that was really blocked, not for one
 * whose `src` was empty or unfetchable to begin with.
 */
const policyBlockedImageNodes = new WeakSet<object>();

/**
 * Applies an optional host rewrite, then react-markdown's protocol allowlist,
 * then blanks an image `src` the image policy does not allow. Hosts map DIAL
 * `files/{bucket}/{path}` ids to download URLs without the renderer
 * constructing `/api` paths itself.
 */
const composeUrlTransform = (
  hostTransform: ((url: string) => string) | undefined,
  isImageAllowed: MarkdownImagePolicy['isImageAllowed'],
): UrlTransform => {
  return (url, key, node) => {
    const safeUrl = defaultUrlTransform(
      hostTransform ? hostTransform(url) : url,
    );
    if (key !== 'src' || !IMAGE_SOURCE_TAGS.has(node.tagName)) return safeUrl;
    const verdict = classifyMarkdownImageUrl(safeUrl, isImageAllowed);
    if (verdict === MarkdownImageUrlVerdict.Allowed) return safeUrl;
    /* An empty `src` makes no request; the `img` component renders the placeholder. */
    if (verdict === MarkdownImageUrlVerdict.Blocked) {
      policyBlockedImageNodes.add(node);
    }
    return '';
  };
};

/**
 * Default react-markdown component overrides shared across all consumers.
 * `cit` isn't a known JSX intrinsic element (see the sanitize schema above
 * for why it's allow-listed), so it's added via a cast rather than the
 * `Components` type literal directly. Renders the tag as literal text by
 * default — a consumer that cares about `<cit>` elements
 * (`@epam/ai-dial-quotations`'s
 * `useCitationMarkdownComponents`) overrides this via its own `components`
 * prop; every other consumer sees the markup without mounting an unstyled
 * custom element.
 */
const renderCitTagAsText = ({
  children,
  ...props
}: {
  'data-id'?: string;
  children?: ReactNode;
}) => (
  <>
    {props['data-id'] == null ? '<cit>' : `<cit data-id="${props['data-id']}">`}
    {children}
    {'</cit>'}
  </>
);

export const defaultMarkdownComponents: Components = {
  li: ({ children }) => <li className="mb-1.5 last:mb-0">{children}</li>,
  ...({ cit: renderCitTagAsText } as Components),
};

/** Minimal shape shared by hast text and element nodes, enough to read a cell's plain text. */
interface HastTextLike {
  type: string;
  value?: string;
  children?: HastTextLike[];
}

/** Shape of a hast element node, enough to recognise KaTeX's display-math output. */
interface HastElementLike extends HastTextLike {
  tagName?: string;
  properties?: Record<string, unknown>;
}

/**
 * Recognises the markup `rehype-katex` emits for block math. With MathML output
 * KaTeX wraps both inline and display formulas in `<span class="katex">`; only
 * the `display="block"` attribute on the inner `<math>` tells them apart.
 */
const isDisplayMathElement = (node: HastElementLike | undefined): boolean => {
  const className = node?.properties?.className;

  if (!Array.isArray(className) || !className.includes('katex')) return false;

  const children = (node?.children ?? []) as HastElementLike[];

  return children.some(
    (child) =>
      child.type === 'element' &&
      child.tagName === 'math' &&
      child.properties?.display === 'block',
  );
};

/*
 * GFM column alignment (`:---`, `---:`, `:---:`) survives the pipeline as the
 * hast `align` property on each cell. It maps to logical text-align utilities
 * rather than physical ones so an aligned table still flips with the document
 * direction, like the rest of the renderer.
 */
const TABLE_ALIGN_CLASSES: Record<string, string> = {
  left: 'text-start',
  center: 'text-center',
  right: 'text-end',
};

/** Returns the text-align class for a table cell's GFM column alignment, or `undefined` when the column is unaligned. */
const getTableCellAlignClass = (
  node: HastElementLike | undefined,
): string | undefined => {
  const align = node?.properties?.align;

  return typeof align === 'string' ? TABLE_ALIGN_CLASSES[align] : undefined;
};

/** Recursively concatenates the text content of a hast node. */
const getNodeText = (node: HastTextLike | undefined): string => {
  if (!node) return '';
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(getNodeText).join('');
};

/** Everything `buildMarkdownComponents` needs beyond the className overrides. */
interface MarkdownComponentOptions {
  isStreaming?: boolean;
  codeBlockCopyLabel?: string;
  codeBlockCopiedLabel?: string;
  codeBlockDownloadLabel?: string;
  codeBlockTheme?: CodeBlockTheme;
  tableActionLabels?: MarkdownTableActionLabels;
  tableDownloadFilename?: string;
  tableOnOpenInCanvas?: (markdown: string) => void;
  tableScrollRegionAriaLabel?: string;
  mathScrollRegionAriaLabel?: string;
  codeBlockScrollRegionAriaLabel?: string;
}

const buildMarkdownComponents = (
  cn: MarkdownRendererClassNames,
  {
    isStreaming,
    codeBlockCopyLabel,
    codeBlockCopiedLabel,
    codeBlockDownloadLabel,
    codeBlockTheme,
    tableActionLabels,
    tableDownloadFilename,
    tableOnOpenInCanvas,
    tableScrollRegionAriaLabel,
    mathScrollRegionAriaLabel,
    codeBlockScrollRegionAriaLabel,
  }: MarkdownComponentOptions,
): Components => ({
  h1: ({ children }) => <h1 className={cn.h1}>{children}</h1>,
  h2: ({ children }) => <h2 className={cn.h2}>{children}</h2>,
  h3: ({ children }) => <h3 className={cn.h3}>{children}</h3>,
  h4: ({ children }) => <h4 className={cn.h4}>{children}</h4>,
  h5: ({ children }) => <h5 className={cn.h5}>{children}</h5>,
  h6: ({ children }) => (
    <h6 className={mergeClasses(styles.h6, cn.h6)}>{children}</h6>
  ),
  /*
   * `break-words` is structural rather than typographic: an unbreakable token
   * (typically a long URL) would otherwise overflow its container and get
   * clipped by any ancestor that hides overflow, e.g. a line-clamped quote.
   */
  p: ({ children }) => (
    <p className={mergeClasses('wrap-break-word', cn.p)}>{children}</p>
  ),
  /*
   * An `outside` marker is painted in the list's start padding, so that padding
   * has to be wide enough for the widest marker or the marker overflows and is
   * cut off by whichever ancestor scrolls or hides overflow — at 14px a
   * two-digit `17.` already did. `2em` tracks the element's own font size and
   * holds a three-digit marker; `ul` matches it so mixed lists stay aligned.
   */
  ul: ({ children }) => (
    <ul className={mergeClasses('list-disc ps-[2em]', cn.ul)}>{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className={mergeClasses('list-decimal ps-[2em]', cn.ol)}>{children}</ol>
  ),
  strong: ({ children }) => (
    <strong className={cn.strong ?? 'dial-body-paragraph-semi-text'}>
      {children}
    </strong>
  ),
  em: ({ children }) => <em className={cn.em ?? 'italic'}>{children}</em>,
  pre: ({ children }) => <>{children}</>,
  code: ({ children, className }) => {
    const language = /language-(\w+)/.exec(className ?? '')?.[1] ?? '';
    const raw = String(children);
    const isBlock = !!language || raw.includes('\n');

    if (isBlock) {
      return (
        <MarkdownCodeBlock
          language={language}
          value={raw.replace(/\n$/, '')}
          isStreaming={isStreaming}
          theme={codeBlockTheme}
          copyLabel={codeBlockCopyLabel}
          copiedLabel={codeBlockCopiedLabel}
          downloadLabel={codeBlockDownloadLabel}
          scrollRegionAriaLabel={codeBlockScrollRegionAriaLabel}
          containerClassName={cn.codeBlockContainer}
          headerClassName={cn.codeBlockHeader}
          codeClassName={cn.codeFont}
        />
      );
    }

    return (
      <code
        className={mergeClasses(
          'rounded px-1 py-0.5',
          styles.codeInline,
          cn.codeInlineFont ?? 'dial-code-text',
          cn.codeInline,
        )}
      >
        {children}
      </code>
    );
  },
  blockquote: ({ children }) => (
    <blockquote
      className={mergeClasses(
        'border-s-2 py-1 ps-4',
        styles.blockquote,
        cn.blockquote,
      )}
    >
      {children}
    </blockquote>
  ),
  /*
   * `composeUrlTransform` has already blanked a blocked `src`. An empty `src`
   * the policy did not blank (`![x]()`, a `data:` URL) renders as a plain
   * `img` without `src`, which shows its alt text and fetches nothing.
   */
  img: ({ node, src, alt, ...props }) => {
    if (src) return <img src={src} alt={alt} {...props} />;
    if (node != null && policyBlockedImageNodes.has(node)) {
      return <BlockedMarkdownImage alt={alt} textClassName={cn.blockedImage} />;
    }
    return <img alt={alt} {...props} />;
  },
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={mergeClasses(
        'wrap-break-word underline decoration-current/60 underline-offset-2 hover:decoration-current focus-visible:outline-1 focus-visible:outline-offset-2',
        styles.link,
        cn.link,
      )}
    >
      {children}
    </a>
  ),
  hr: () => (
    <hr
      className={mergeClasses('my-5 border-t', styles.secondaryBorder, cn.hr)}
    />
  ),
  del: ({ children }) => (
    <del className={mergeClasses('opacity-75', cn.del)}>{children}</del>
  ),
  input: ({ type, checked }) =>
    type === 'checkbox' ? (
      <MarkdownTaskCheckbox checked={checked ?? false} />
    ) : null,
  span: ({ children, node, ...props }) =>
    isDisplayMathElement(node) ? (
      <MarkdownMathBlock
        className={cn.mathBlock}
        scrollRegionAriaLabel={mathScrollRegionAriaLabel}
      >
        {children}
      </MarkdownMathBlock>
    ) : (
      <span {...props}>{children}</span>
    ),
  table: ({ children }) => (
    <MarkdownTable
      classNames={cn}
      actionLabels={tableActionLabels}
      downloadFilename={tableDownloadFilename}
      onOpenInCanvas={tableOnOpenInCanvas}
      isStreaming={isStreaming}
      scrollRegionAriaLabel={tableScrollRegionAriaLabel}
    >
      {children}
    </MarkdownTable>
  ),
  tr: ({ children, node }) => {
    const cells = (node?.children.filter((child) => child.type === 'element') ??
      []) as (HastTextLike & { tagName?: string })[];
    const isHeaderRow = cells.some((cell) => cell.tagName === 'th');
    const nonEmptyCount = cells.filter(
      (cell) => getNodeText(cell).trim().length > 0,
    ).length;
    const isSectionRow =
      !isHeaderRow && cells.length > 1 && nonEmptyCount === 1;

    return (
      <tr
        className={mergeClasses(
          tableStyles.row,
          isSectionRow && tableStyles.sectionRow,
        )}
      >
        {children}
      </tr>
    );
  },
  th: ({ children, node }) => (
    <th
      scope="col"
      className={mergeClasses(
        'sticky top-0 z-2 max-w-96 px-3 py-2.5 text-start wrap-break-word whitespace-normal',
        getTableCellAlignClass(node),
        tableStyles.rowDivider,
        tableStyles.tableHeaderCell,
        cn.tableHeaderFont ?? 'dial-tiny-lead-semi-text',
        cn.tableCell,
        cn.tableHeader,
      )}
    >
      {children}
    </th>
  ),
  td: ({ children, node }) => (
    <td
      className={mergeClasses(
        'max-w-96 px-3 py-[7px] align-top wrap-anywhere whitespace-normal',
        getTableCellAlignClass(node),
        tableStyles.rowDivider,
        cn.tableBodyCell,
        cn.tableCell,
      )}
    >
      {children}
    </td>
  ),
});

/** Markdown renderer with GFM support. Styling is driven by `classNames`; structural overrides via `components`. */
export const MarkdownRenderer: FC<MarkdownRendererProps> = memo(
  ({
    content,
    containerClassName,
    isStreaming,
    streamCharactersPerSecond,
    classNames = EMPTY_CLASS_NAMES,
    components,
    urlTransform,
    rehypePlugins = EMPTY_REHYPE_PLUGINS,
    isRawHtmlEnabled = true,
    thinkingLabel = 'Thinking',
    codeBlockCopyLabel,
    codeBlockCopiedLabel,
    codeBlockDownloadLabel,
    codeBlockTheme,
    colors,
    tableActionLabels,
    tableDownloadFilename,
    tableOnOpenInCanvas,
    tableScrollRegionAriaLabel,
    mathScrollRegionAriaLabel,
    codeBlockScrollRegionAriaLabel,
  }) => {
    const displayedContent = useStreamedMarkdownContent(
      content,
      isStreaming,
      streamCharactersPerSecond,
    );
    const processedContent = useMemo(
      () => preprocessLaTeX(displayedContent),
      [displayedContent],
    );

    const needsMath = useMemo(
      () => hasMathContent(processedContent),
      [processedContent],
    );

    const [katexPlugin, setKatexPlugin] = useState<
      NonNullable<Options['rehypePlugins']>[number] | null
    >(null);

    /*
     * KaTeX and its stylesheet are loaded on demand, the first time a message
     * actually contains a math block, so plain-text/code-only conversations
     * never pull the ~150 KB engine into the initial bundle.
     */
    useEffect(() => {
      if (!needsMath || katexPlugin) return;

      let cancelled = false;
      const loadKatex = async () => {
        const [katexModule] = await Promise.all([
          import('rehype-katex'),
          import('katex/dist/katex.min.css'),
        ]);
        if (!cancelled) {
          setKatexPlugin([
            katexModule.default,
            { output: 'mathml', strict: false },
          ]);
        }
      };
      void loadKatex();

      return () => {
        cancelled = true;
      };
    }, [needsMath, katexPlugin]);

    /*
     * Pipeline order matters: raw HTML is re-parsed first, KaTeX (once loaded)
     * turns math spans into MathML, sanitization runs over everything both
     * passes produced, and space runs are then preserved on the sanitized tree.
     * With raw HTML disabled, raw nodes become literal text instead of being
     * re-parsed.
     */
    const effectiveRehypePlugins = useMemo(
      () => [
        ...(isRawHtmlEnabled ? preKatexRehypePlugins : rawAsTextRehypePlugins),
        ...(katexPlugin ? [katexPlugin] : []),
        sanitizeRehypePlugin,
        rehypePreserveSpaces,
        ...rehypePlugins,
      ],
      [isRawHtmlEnabled, katexPlugin, rehypePlugins],
    );

    const cssVars = buildCssVars({
      '--cm-markdown-border': colors?.border,
      '--cm-blockquote-border': colors?.blockquoteBorder,
      '--cm-blockquote-text': colors?.blockquoteText,
      '--cm-link-text': colors?.linkText,
      '--cm-link-focus': colors?.linkFocus,
      '--cm-table-header-text': colors?.tableHeaderText,
      '--cm-h6-text': colors?.headingSixText,
      '--cm-code-inline-bg': colors?.inlineCodeBackground,
      '--cm-code-inline-text': colors?.inlineCodeText,
      '--cm-math-scrollbar': colors?.mathScrollbar,
      '--cm-math-focus': colors?.mathFocus,
      '--cm-blocked-image-text': colors?.blockedImageText,
    });

    const { isImageAllowed } = useMarkdownImagePolicy();
    const effectiveUrlTransform = useMemo(
      () => composeUrlTransform(urlTransform, isImageAllowed),
      [urlTransform, isImageAllowed],
    );

    const mergedComponents = useMemo(
      () => ({
        ...buildMarkdownComponents(classNames, {
          isStreaming,
          codeBlockCopyLabel,
          codeBlockCopiedLabel,
          codeBlockDownloadLabel,
          codeBlockTheme,
          tableActionLabels,
          tableDownloadFilename,
          tableOnOpenInCanvas,
          tableScrollRegionAriaLabel,
          mathScrollRegionAriaLabel,
          codeBlockScrollRegionAriaLabel,
        }),
        ...defaultMarkdownComponents,
        ...components,
      }),
      [
        classNames,
        isStreaming,
        codeBlockCopyLabel,
        codeBlockCopiedLabel,
        codeBlockDownloadLabel,
        codeBlockTheme,
        tableActionLabels,
        tableDownloadFilename,
        tableOnOpenInCanvas,
        tableScrollRegionAriaLabel,
        mathScrollRegionAriaLabel,
        codeBlockScrollRegionAriaLabel,
        components,
      ],
    );

    if (isStreaming && !displayedContent) {
      return <ThinkingShimmer label={thinkingLabel} colors={colors} />;
    }

    /*
     * Inherited by every element, so long unbreakable tokens (e.g. URLs) wrap
     * instead of widening the message and causing a horizontal scrollbar.
     */
    return (
      <div
        style={cssVars}
        className={mergeClasses('wrap-anywhere', containerClassName)}
      >
        <ReactMarkdown
          remarkPlugins={remarkPlugins}
          rehypePlugins={effectiveRehypePlugins}
          components={mergedComponents}
          urlTransform={effectiveUrlTransform}
        >
          {processedContent}
        </ReactMarkdown>
      </div>
    );
  },
);
