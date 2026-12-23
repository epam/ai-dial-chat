#!/usr/bin/env node
/*
 * Fails when apps/*\/src or libs/*\/src sets typography outside the kit's
 * `dial-*-text` scale. Every check here is exact, so every hit is a finding;
 * the judgement calls (hand-rolled components, loading states, a11y) stay in
 * the `ui-kit-review` skill, whose diff scanner reuses these checks.
 *
 *   node scripts/validate-kit-typography.mjs          # report
 *   node scripts/validate-kit-typography.mjs --check  # exit 1 on a finding
 *
 * Signals:
 *   custom-typography-class   text-xs…text-9xl, text-[13px], font-<weight|family>,
 *                             leading-*, tracking-* in TS/TSX
 *   custom-typography-style   fontSize/lineHeight/fontWeight/fontFamily/
 *                             letterSpacing with a value in TS/TSX (forwarding
 *                             the host's own field is not a value)
 *   custom-typography-css     font-size/line-height/font-weight/letter-spacing/
 *                             font-family/font in a stylesheet, except a
 *                             fallback-free (or `inherit`) var, `inherit`, or an
 *                             em size
 *   redefined-kit-typography  a local `.dial-*-text { … }` rule
 *   typography-important      `!important` on a typography property
 *   lead-text-double-case     uppercase/tracking-*\/.toUpperCase() beside a
 *                             `*-lead-*` class, which cases and tracks itself
 *   unknown-typography        a `dial-*-text` class the installed kit CSS lacks
 *   unused-ignore             a kit-typography-ignore with no reason, or one
 *                             that hides nothing
 *
 * A deliberate exception takes a comment on its own line or the line above:
 * `kit-typography-ignore: <why>`. The reason is required.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const KIT_CSS = 'node_modules/@epam/ai-dial-ui-kit/dist/index.css';

/*
 * Accepted exceptions: the 404 hero numeral is larger than the kit's biggest
 * step (`dial-display1-text`, 32/48); the welcome greeting is light 36px
 * (`font-light text-4xl`) while every kit display step is semibold; the
 * celebration scenes copy the computed type of real page text onto their
 * decorative artwork.
 */
export const TYPOGRAPHY_EXEMPT_PATHS = [
  /^apps\/chat\/src\/pages\/NotFound\//,
  /^apps\/chat\/src\/components\/NewConversationComposer\/NewConversationComposer\.tsx$/,
  /^libs\/celebrations\//,
];

/*
 * A stylesheet may declare what `.claude/rules/libs.md` allows: a
 * caller-driven var with no fallback or an `inherit` fallback, plain
 * `inherit`, and `em`-relative sizing (the pseudo-element glyph case, which
 * needs its own comment). A var with any other fallback is reported.
 */
const isAllowedTypographyValue = (value) =>
  /^var\(--[\w-]+(,\s*inherit)?\)$/.test(value) ||
  value === 'inherit' ||
  /^[\d.]+em$/.test(value);

/* Forwarding the host's own value (`fontFamily: typography?.fontFamily`) sets nothing. */
const isForwardedField = (name, value) =>
  value.endsWith(`.${name}`) && /^[\w.?]+$/.test(value);

export const TYPOGRAPHY_SIGNALS = [
  {
    id: 'custom-typography-class',
    test: (path) => /\.tsx?$/.test(path),
    re: /(?:^|[\s'"`:])((?:[a-z-]+:)*(?:text-(?:xs|sm|base|lg|[2-9]?xl|\[[\d.]+(?:px|rem|em)\])|font-(?:mono|serif|sans|thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\[\d+\])|leading-[\w[\].-]+|tracking-[\w[\].-]+))(?=$|[\s'"`!])/,
    hint: 'Tailwind size/weight/family/leading/tracking utility — use a kit `dial-*-text` class (`font-mono` → `dial-code-text`) (getEntityDetails("typography"))',
  },
  {
    id: 'custom-typography-style',
    test: (path) => /\.tsx?$/.test(path),
    /* A value, not a `fontFamily: string` field of a *Typography interface. */
    re: /\b(fontSize|lineHeight|fontWeight|fontFamily|letterSpacing)\s*:(?!\s*(?:string|number)\b)\s*([^,;}\n]*)/,
    allow: (match) => isForwardedField(match[1], match[2].trim()),
    hint: 'inline typography style — use a kit `dial-*-text` class',
  },
  {
    id: 'custom-typography-css',
    test: (path) => /\.s?css$/.test(path),
    re: /^\s*((?:font-size|line-height|font-weight|letter-spacing|font-family|font)\s*:\s*([^;{}]*?))\s*(?:;|$)/,
    allow: (match) => isAllowedTypographyValue(match[2]),
    hint: 'typography declared in a stylesheet — only a fallback-free (or `inherit`) caller var, `inherit`, or an em-relative pseudo-element glyph with a comment',
  },
  {
    id: 'redefined-kit-typography',
    test: (path) => /\.s?css$/.test(path),
    re: /\.dial-[a-z0-9-]+-text\b[^{]*\{/,
    hint: 'a local `.dial-*-text` rule shadows the kit scale and drifts on upgrade',
  },
  {
    id: 'typography-important',
    test: (path) => /\.s?css$/.test(path),
    re: /(font-size|line-height|font-weight|letter-spacing)\s*:[^;]*!important/,
    hint: '`!important` on typography overrides the class the caller passed',
  },
  {
    id: 'lead-text-double-case',
    test: (path) => /\.tsx?$/.test(path),
    re: /dial-[a-z]+-lead[a-z-]*-text[^'"`]*\b(uppercase|tracking-)|\b(uppercase|tracking-[\w[\].-]+)[^'"`]*dial-[a-z]+-lead[a-z-]*-text|-lead[a-z-]*-text[^\n]*\.toUpperCase\(/,
    hint: '`*-lead-*` classes uppercase and track themselves — drop `uppercase`/`tracking-*`/`.toUpperCase()`',
  },
];

export const UNKNOWN_TYPOGRAPHY_HINT =
  'not a class in the installed kit CSS — it compiles to nothing (unless it is a lib-owned public class)';

/** The `dial-*-text` classes the installed kit CSS defines, or `null` without the kit. */
export const readKitTypography = (root = process.cwd()) => {
  const kitCss = join(root, KIT_CSS);
  if (!existsSync(kitCss)) return null;
  const css = readFileSync(kitCss, 'utf8');
  return new Set(
    [...css.matchAll(/\.(dial-[a-z0-9-]+-text)\b/g)].map((m) => m[1]),
  );
};

export const isReviewedFile = (path) =>
  /^(apps\/[^/]+|libs\/[^/]+)\/src\/.*\.(tsx?|s?css)$/.test(path) &&
  !/\/(dist|out-tsc)\//.test(path) &&
  !path.startsWith('apps/chat-api/');

export const isSpecFile = (path) =>
  /\/tests\/|\.spec\.|\.stories\.|\/mocks\//.test(path);

export const isCommentLine = (text) => /^\s*(\/\/|\/\*|\*|\{\/\*)/.test(text);

/**
 * The typography findings on one source line.
 * @param {string} path - repo-relative path of the file
 * @param {string} text - the line
 * @param {Set<string> | null} kitTypography - from `readKitTypography`; `null` skips `unknown-typography`
 * @returns {Array<{ id: string, hint: string, detail: string | undefined }>}
 */
export const typographyFindingsOnLine = (path, text, kitTypography) => {
  if (TYPOGRAPHY_EXEMPT_PATHS.some((re) => re.test(path))) return [];
  const found = [];
  for (const signal of TYPOGRAPHY_SIGNALS) {
    const match = signal.test(path) && text.match(signal.re);
    if (match && !signal.allow?.(match)) {
      found.push({ id: signal.id, hint: signal.hint, detail: match[1] });
    }
  }
  if (kitTypography) {
    for (const [, name] of text.matchAll(/\b(dial-[a-z0-9-]+-text)\b/g)) {
      if (!name.startsWith('dial-kit-') && !kitTypography.has(name)) {
        found.push({
          id: 'unknown-typography',
          hint: UNKNOWN_TYPOGRAPHY_HINT,
          detail: name,
        });
      }
    }
  }
  return found;
};

const IGNORE_RE = /kit-typography-ignore:\s*(\S?)/;

/**
 * Lists the typography findings in every tracked source file under `root`.
 * @param {string} root - the workspace root, a git checkout
 * @param {string[]} [files] - repo-relative paths to scan instead of `git ls-files`
 * @returns {Array<{ file: string, line: number, signal: string, detail: string }>}
 */
export const findKitTypographyFindings = (root, files) => {
  const kitTypography = readKitTypography(root);
  const paths =
    files ??
    execFileSync('git', ['ls-files', 'apps', 'libs'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\n')
      .filter(Boolean);
  const findings = [];
  for (const file of paths) {
    if (!isReviewedFile(file) || isSpecFile(file)) continue;
    const full = join(root, file);
    if (!existsSync(full)) continue;
    const lines = readFileSync(full, 'utf8').split('\n');
    const ignores = new Map();
    const raw = [];
    lines.forEach((text, index) => {
      const line = index + 1;
      const ignore = IGNORE_RE.exec(text);
      if (ignore && !ignore[1]) {
        findings.push({
          file,
          line,
          signal: 'unused-ignore',
          detail: 'kit-typography-ignore needs a reason after the colon',
        });
      } else if (ignore) {
        ignores.set(line, false);
      }
      if (isCommentLine(text)) return;
      for (const found of typographyFindingsOnLine(file, text, kitTypography)) {
        raw.push({
          file,
          line,
          signal: found.id,
          detail: found.detail ?? text.trim().slice(0, 100),
        });
      }
    });
    for (const finding of raw) {
      const at = [finding.line, finding.line - 1].find((l) => ignores.has(l));
      if (at === undefined) findings.push(finding);
      else ignores.set(at, true);
    }
    for (const [line, used] of ignores) {
      if (!used) {
        findings.push({
          file,
          line,
          signal: 'unused-ignore',
          detail: 'kit-typography-ignore hides no finding; remove it',
        });
      }
    }
  }
  return findings.sort((a, b) =>
    a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1,
  );
};

const HOW_TO_FIX = `How to fix: use a kit dial-*-text class (getEntityDetails("typography") in the
@epam/ai-dial-ui-kit MCP); in a lib, take it from a *ClassName prop default.
A deliberate exception takes "kit-typography-ignore: <why>" on the line or the line above.`;

const main = () => {
  const isCheck = process.argv.includes('--check');
  const root = process.cwd();
  if (!readKitTypography(root)) {
    console.log(`! ${KIT_CSS} not found — unknown-typography skipped`);
  }
  const findings = findKitTypographyFindings(root);
  if (findings.length === 0) {
    console.log('kit typography: no findings.');
    return;
  }
  for (const f of findings) {
    console.log(`${f.file}:${f.line}  ${f.signal}  ${f.detail}`);
  }
  console.log(`\n${HOW_TO_FIX}`);
  if (isCheck) process.exitCode = 1;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
