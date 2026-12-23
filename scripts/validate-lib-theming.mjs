#!/usr/bin/env node
/*
 * Fails when a lib paints a color or a type step the host cannot replace:
 * every color in libs/* comes from a `*Colors` prop through a CSS custom
 * property, and every `dial-*-text` class from a `*ClassName` prop default.
 * The rule and the fix recipe are in .claude/rules/libs.md ("Typography and
 * color utility classes as props"). Typography outside the kit scale (raw
 * Tailwind font utilities, font CSS) is the `ui-kit-review` scanner's job.
 *
 *   node scripts/validate-lib-theming.mjs                     # all libs, report
 *   node scripts/validate-lib-theming.mjs catalog chat-shared # some libs
 *   node scripts/validate-lib-theming.mjs --base origin/development
 *   node scripts/validate-lib-theming.mjs --check             # exit 1 on a finding
 *   node scripts/validate-lib-theming.mjs --json
 *
 * Signals:
 *   tailwind-color-class    a color utility in a lib .ts/.tsx (kit or theme
 *                           color, Tailwind palette color, arbitrary color)
 *   literal-color           a hex/rgb()/named color in a lib stylesheet with
 *                           no var() around it
 *   var-not-set-from-props  the outermost var() of a color declaration is set
 *                           by no buildCssVars/style object in that lib
 *   hardcoded-typography    a dial-*-text class outside a *ClassName prop
 *                           default, a *ClassName styles key, a ?? / ||
 *                           fallback, a *ClassNames map constant or a
 *                           getDefault*ClassName function
 *   unused-ignore           a lib-theming-ignore comment that hides nothing
 *
 * A hit that must stay (a workaround for a kit bug, or a var a parent sets
 * through a computed key: `computed key set in <file>`) takes
 * `lib-theming-ignore: <why>`, trailing the line or on a line of its own above
 * it. The reason is required.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/*
 * `chat-api-client` renders nothing. `celebrations` is decorative scene
 * artwork whose colors are part of the drawing, not themable UI.
 */
const SKIPPED_LIBS = new Set(['chat-api-client', 'celebrations']);

const COLOR_PROPERTY_RE =
  /^(color|background|background-color|border(-(top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?(-color)?|outline(-color)?|fill|stroke|caret-color|text-decoration-color|accent-color|box-shadow|column-rule-color)$/;

const COLOR_DECL_IN_KIT_RE =
  /(?:^|;)\s*(?:color|background-color|border(?:-[a-z-]+)?-color|outline-color|fill|stroke|--tw-ring-color|--tw-shadow-color|text-decoration-color|caret-color|accent-color)\s*:/;

const TAILWIND_PALETTE_RE =
  /^(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}$|^(white|black)$/;

const COLOR_UTILITY_PREFIX_RE =
  /^(text|bg|border(?:-[xytrblse])?|outline|ring|fill|stroke|divide|placeholder|decoration|caret|accent|from|via|to|shadow)-(.+)$/;

/* Not theme colors, so they may stay hardcoded. */
const NEUTRAL_VALUES = new Set(['transparent', 'inherit', 'current', 'none']);

const IGNORE_RE = /lib-theming-ignore:\s*(\S?)/;

const loadKitColorClasses = (root) => {
  const classes = new Set();
  const kitCss = join(root, 'node_modules/@epam/ai-dial-ui-kit/dist/index.css');
  if (!existsSync(kitCss)) return classes;
  const css = readFileSync(kitCss, 'utf8');
  for (const match of css.matchAll(/\.((?:[a-z0-9-]|\\.)+)\{([^{}]*)\}/g)) {
    const name = match[1].replace(/\\(.)/g, '$1');
    if (name.includes(':')) continue;
    if (COLOR_DECL_IN_KIT_RE.test(match[2])) classes.add(name);
  }
  return classes;
};

/*
 * The kit CSS only holds classes the kit itself uses; the workspace Tailwind
 * theme declares the full color set (`--background-color-error` → `bg-error`).
 */
const THEME_NAMESPACES = {
  color: [
    'text',
    'bg',
    'border',
    'outline',
    'ring',
    'fill',
    'stroke',
    'divide',
    'decoration',
    'caret',
    'accent',
    'from',
    'via',
    'to',
    'shadow',
    'placeholder',
  ],
  'background-color': ['bg'],
  'text-color': ['text'],
  'border-color': ['border', 'divide'],
  'outline-color': ['outline'],
  'ring-color': ['ring'],
  fill: ['fill'],
  stroke: ['stroke'],
};

const loadThemeColorClasses = (root, classes) => {
  const themeCss = join(root, 'tools/tailwind/theme.css');
  if (!existsSync(themeCss)) return classes;
  const css = readFileSync(themeCss, 'utf8');
  for (const match of css.matchAll(/--([a-z0-9-]+)\s*:/g)) {
    for (const [namespace, prefixes] of Object.entries(THEME_NAMESPACES)) {
      if (!match[1].startsWith(`${namespace}-`)) continue;
      const name = match[1].slice(namespace.length + 1);
      for (const prefix of prefixes) classes.add(`${prefix}-${name}`);
    }
  }
  return classes;
};

const isColorUtility = (rawToken, kitColorClasses) => {
  const token = rawToken
    .replace(/^!/, '')
    .split(':')
    .pop()
    .replace(/^!|!$/g, '');
  const match = COLOR_UTILITY_PREFIX_RE.exec(token);
  if (!match) return false;
  const value = match[2].replace(/\/\d+$/, '');
  if (NEUTRAL_VALUES.has(value)) return false;
  if (kitColorClasses.has(token)) return true;
  if (TAILWIND_PALETTE_RE.test(value)) return true;
  return /^\[(#|var\(|rgb|hsl|color-mix|oklch)/.test(value);
};

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (
        ['node_modules', 'dist', 'tests', '__tests__', 'stories'].includes(
          entry,
        )
      )
        continue;
      walk(full, out);
    } else if (
      /\.(tsx|ts|scss|css)$/.test(entry) &&
      !/\.(spec|test|stories)\.[jt]sx?$/.test(entry) &&
      !entry.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out;
};

const changedFiles = (root, base) => {
  const output = execFileSync(
    'git',
    ['diff', '--name-only', `${base}...HEAD`],
    { cwd: root, encoding: 'utf8' },
  );
  const uncommitted = execFileSync('git', ['diff', '--name-only', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  });
  return new Set(
    `${output}\n${uncommitted}`
      .split('\n')
      .filter(Boolean)
      .map((file) => join(root, file)),
  );
};

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/* Blanks comments but keeps their newlines, so line numbers stay exact. */
const stripComments = (text) =>
  text.replace(
    /\/\*[\s\S]*?\*\/|(^|[^:'"`])\/\/[^\n]*/g,
    (c, prefix = '') => prefix + c.slice(prefix.length).replace(/[^\n]/g, ' '),
  );

/*
 * Line by line rather than by string literal: an apostrophe in JSX text would
 * otherwise shift the quote pairing and misplace or hide hits.
 */
const SCALE_CLASS_RE = /^dial-[a-z0-9-]+-text$/;
/*
 * A camelCase `*className` prop default (`titleClassName = '…'`, Prettier puts
 * spaces around a default's `=` but none in a JSX attribute), a `*ClassName:`
 * key in a styles object, or a `??`/`||` fallback after a prop is the allowed
 * place for a scale class: the host can replace it. A SCREAMING_CASE constant
 * or a JSX `className="…"` is not.
 */
const DEFAULT_CONTEXT_RE =
  /\b(?:[a-z]\w*)?[cC]lassName\??\s+=\s|\b(?:[a-z]\w*)?[cC]lassName\??:\s|(\?\?|\|\|)\s*['"`]/;
const DEFAULT_OPENER_RE =
  /(\b(?:[a-z]\w*)?[cC]lassName\??\s+=|\?\?|\|\||\b(?:[a-z]\w*)?[cC]lassName\??:)\s*(mergeClasses\()?\s*$/;

/*
 * A JSX `className="…dial-x-text…"` (no spaces around `=`) is hardcoded even
 * when a `?? '…'` fallback elsewhere on the line makes it look like a default.
 */
const isInJsxClassAttribute = (lineText, className) =>
  new RegExp(
    `\\b(?:[a-z]\\w*)?[cC]lassName=(?:"[^"]*|\\{\\s*['"\`][^'"\`]*)\\b${className}\\b`,
  ).test(lineText);

/*
 * Two blocks count as defaults as a whole: a constant typed as a `*ClassNames`
 * map (`DEFAULT_MARKDOWN_CLASS_NAMES: MarkdownRendererClassNames = {…}`), the
 * default or a preset of that map prop, and a `getDefault*ClassName` function
 * that picks a prop's default by variant (`nameClassName ?? getDefaultNameClassName(…)`).
 * A block ends where its braces balance again, or, when it opens none (a
 * one-line or parenthesised arrow), on the first line that ends with `;`,
 * wherever it is indented.
 */
const DEFAULT_BLOCK_OPEN_RE =
  /\bconst\s+\w+\s*:\s*\w*ClassNames\b[^=]*=\s*\{|\bconst\s+getDefault\w*ClassNames?\s*=|\bfunction\s+getDefault\w*ClassNames?\b/;

const countChar = (text, char) => text.split(char).length - 1;

const scanTsx = (file, text, findings, kitColorClasses) => {
  const lines = stripComments(text).split('\n');
  /* `null` outside a default block; inside, the open brace depth so far. */
  let blockDepth = null;
  let hasBlockBrace = false;
  lines.forEach((lineText, index) => {
    if (blockDepth === null && DEFAULT_BLOCK_OPEN_RE.test(lineText)) {
      blockDepth = 0;
      hasBlockBrace = false;
    }
    const isInDefaultBlock = blockDepth !== null;
    const isDefault =
      isInDefaultBlock ||
      DEFAULT_CONTEXT_RE.test(lineText) ||
      DEFAULT_OPENER_RE.test(lines[index - 1] ?? '');
    if (isInDefaultBlock) {
      const opened = countChar(lineText, '{');
      blockDepth += opened - countChar(lineText, '}');
      hasBlockBrace ||= opened > 0;
      const isClosed = hasBlockBrace ? blockDepth <= 0 : /;\s*$/.test(lineText);
      if (isClosed) blockDepth = null;
    }
    for (const raw of lineText.split(/[\s'"`{},;]+/)) {
      const token = raw.replace(/[)>]+$/, '');
      if (!token) continue;
      const bare = token.split(':').pop().replace(/^!|!$/g, '');
      let signal = null;
      if (isColorUtility(token, kitColorClasses))
        signal = 'tailwind-color-class';
      else if (
        SCALE_CLASS_RE.test(bare) &&
        (!isDefault || isInJsxClassAttribute(lineText, bare))
      )
        signal = 'hardcoded-typography';
      if (signal) {
        findings.push({ file, line: index + 1, signal, detail: token });
      }
    }
  });
};

/* The first `var()` is the outermost one, also inside a shorthand like `1px solid var(--x, …)`. */
const firstVarName = (value) => /var\(\s*(--[\w-]+)/.exec(value)?.[1];

const scanStyles = (file, text, findings, readVars) => {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, (c) =>
    c.replace(/[^\n]/g, ' '),
  );
  /*
   * A var the stylesheet declares itself (`--fade-bg: var(--cp-fade-bg, …)`)
   * is an alias: a read of it is a read of the var it starts with. One name
   * may be declared in several rules, so every target is kept.
   */
  const aliases = new Map();
  for (const match of clean.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)) {
    const target = firstVarName(match[2]);
    if (!target || target === match[1]) continue;
    aliases.set(match[1], (aliases.get(match[1]) ?? new Set()).add(target));
  }

  for (const match of clean.matchAll(/(^|[;{\s])([a-z-]+)\s*:\s*([^;{}]+);/g)) {
    const property = match[2];
    const value = match[3].trim();
    if (!COLOR_PROPERTY_RE.test(property)) continue;
    const line = lineOf(clean, match.index + match[1].length);
    const outerVar = firstVarName(value);
    if (outerVar) {
      readVars.push({ file, line, name: outerVar, aliases });
      continue;
    }
    /* No var at all: a literal color, possibly inside a shorthand or gradient. */
    const hasLiteralColor =
      /#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla|oklch|color-mix)\(/i.test(value) ||
      /\b(white|black|red|blue|green|gray|grey|orange|yellow|purple)\b/i.test(
        value,
      );
    if (hasLiteralColor) {
      findings.push({
        file,
        line,
        signal: 'literal-color',
        detail: `${property}: ${value}`,
      });
    }
  }
};

const collectSetVars = (text) => {
  const names = new Set();
  /* `buildCssVars({ '--x': … })` and a plain style object `{ '--x': value }`. */
  for (const key of text.matchAll(/['"](--[\w-]+)['"]\s*:/g)) names.add(key[1]);
  return names;
};

/*
 * The one line an ignore comment covers: its own when it trails code, the next
 * one when it stands on a line of its own. A comment with no reason after the
 * colon covers nothing and is reported.
 */
const collectIgnores = (file, text, findings) => {
  const ignores = [];
  text.split('\n').forEach((lineText, index) => {
    const match = IGNORE_RE.exec(lineText);
    if (!match) return;
    if (!match[1]) {
      findings.push({
        file,
        line: index + 1,
        signal: 'unused-ignore',
        detail: 'lib-theming-ignore needs a reason after the colon',
      });
      return;
    }
    const isStandalone = /^\s*(\/\/|\/\*|\*|\{\s*\/\*)/.test(lineText);
    ignores.push({
      line: index + 1,
      covers: isStandalone ? index + 2 : index + 1,
      used: false,
    });
  });
  return ignores;
};

/**
 * Lists the theming findings in `root`'s libs.
 * @param {string} root - the workspace root
 * @param {{ libs?: string[], base?: string | null }} [options] - lib folder
 *   names to scan (all when empty), and a git base to keep only files changed
 *   since it
 * @returns {{ libs: string[], findings: Array<{ lib: string, file: string, line: number, signal: string, detail: string }> }}
 */
export const findThemingFindings = (root, { libs = [], base = null } = {}) => {
  const libsDir = join(root, 'libs');
  const kitColorClasses = loadThemeColorClasses(
    root,
    loadKitColorClasses(root),
  );
  const scannedLibs = readdirSync(libsDir).filter(
    (lib) =>
      !SKIPPED_LIBS.has(lib) &&
      existsSync(join(libsDir, lib, 'src')) &&
      (libs.length === 0 || libs.includes(lib)),
  );
  const onlyFiles = base ? changedFiles(root, base) : null;
  const report = [];

  for (const lib of scannedLibs) {
    const files = walk(join(libsDir, lib, 'src'));
    const findings = [];
    const readVars = [];
    const setVars = new Set();
    const ignoresByFile = new Map();

    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      ignoresByFile.set(file, collectIgnores(file, text, findings));
      if (/\.(tsx|ts)$/.test(file)) {
        for (const name of collectSetVars(text)) setVars.add(name);
        scanTsx(file, text, findings, kitColorClasses);
      } else {
        scanStyles(file, text, findings, readVars);
      }
    }

    /*
     * An outer var no TS in the lib ever sets is a theme token, not a prop.
     * An alias passes only when every declaration of it leads to a set var.
     */
    const isSetFromProps = (name, aliases, seen = new Set()) => {
      if (setVars.has(name)) return true;
      const targets = aliases.get(name);
      if (!targets || seen.has(name)) return false;
      seen.add(name);
      return [...targets].every((target) =>
        isSetFromProps(target, aliases, new Set(seen)),
      );
    };
    for (const read of readVars) {
      if (!isSetFromProps(read.name, read.aliases)) {
        findings.push({
          file: read.file,
          line: read.line,
          signal: 'var-not-set-from-props',
          detail: read.name,
        });
      }
    }

    const kept = findings.filter((finding) => {
      if (finding.signal === 'unused-ignore') return true;
      const ignore = ignoresByFile
        .get(finding.file)
        ?.find(({ covers }) => covers === finding.line);
      if (!ignore) return true;
      ignore.used = true;
      return false;
    });
    for (const [file, ignores] of ignoresByFile) {
      for (const ignore of ignores.filter(({ used }) => !used)) {
        kept.push({
          file,
          line: ignore.line,
          signal: 'unused-ignore',
          detail: 'lib-theming-ignore hides no finding; remove it',
        });
      }
    }

    const scoped = onlyFiles ? kept.filter((f) => onlyFiles.has(f.file)) : kept;
    for (const finding of scoped) {
      report.push({
        lib,
        ...finding,
        file: relative(root, finding.file).split(sep).join('/'),
      });
    }
  }
  report.sort((a, b) =>
    a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1,
  );
  return { libs: scannedLibs, findings: report };
};

const HOW_TO_FIX = `How to fix (.claude/rules/libs.md "Typography and color utility classes as props"):
  - color: add a field to the component's *Colors interface, set it with buildCssVars
    as --<prefix>-<role>, and read it in the .module.scss as
    var(--<prefix>-<role>, var(--<theme-token>, #hex)).
  - typography: add a <element>ClassName prop whose default is the class that was
    hardcoded, applied with mergeClasses.
  - a workaround for a kit bug, or a var a parent sets through a computed key,
    that must stay: "lib-theming-ignore: <why>" trailing the line or on a line
    of its own above it.`;

const main = () => {
  const args = process.argv.slice(2);
  const isJson = args.includes('--json');
  const isCheck = args.includes('--check');
  const baseIndex = args.indexOf('--base');
  const base = baseIndex === -1 ? null : args[baseIndex + 1];
  const libs = args.filter(
    (arg, i) =>
      !arg.startsWith('--') && (baseIndex === -1 || i !== baseIndex + 1),
  );
  const { libs: scanned, findings } = findThemingFindings(process.cwd(), {
    libs,
    base,
  });

  if (isJson) {
    console.log(JSON.stringify(findings, null, 2));
  } else if (findings.length === 0) {
    console.log(`lib theming: no findings in ${scanned.length} lib(s).`);
  } else {
    const bySignal = findings.reduce(
      (map, f) => map.set(f.signal, [...(map.get(f.signal) ?? []), f]),
      new Map(),
    );
    for (const [signal, items] of bySignal) {
      console.log(`\n## ${signal} (${items.length})`);
      for (const f of items) console.log(`${f.file}:${f.line}  ${f.detail}`);
    }
    console.log(`\n${HOW_TO_FIX}`);
  }
  if (isCheck && findings.length > 0) process.exitCode = 1;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
