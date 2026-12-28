#!/usr/bin/env node
/*
 * Finds user-visible text that does not go through translation: in libs/*,
 * text that is not a `*Labels` prop with an English default; in apps/chat,
 * text that is not `t()` with a key from `translation-keys.ts`; plus lib label
 * fields an app site leaves to the English default (validate-i18n-labels.mjs,
 * which reads the app's TypeScript program) and English text repeated under
 * two en.json keys.
 * The rules are in `.claude/rules/all-tsx.md` "User-visible strings go
 * through i18n".
 *
 *   node scripts/validate-i18n.mjs --check                 # npm run validate:i18n; runs before `nx lint` of @epam/chat
 *   node scripts/validate-i18n.mjs                         # list all libs + apps/chat
 *   node scripts/validate-i18n.mjs catalog chat            # some libs, `chat` = apps/chat
 *   node scripts/validate-i18n.mjs --base origin/development
 *   node scripts/validate-i18n.mjs --json
 *
 * --check fails on any finding missing from scripts/i18n.allow.json, on an
 * entry there without a `reason`, on more occurrences of a finding than the
 * entry's `count` (default 1) allows, and on a missing or unparsable
 * apps/chat/tsconfig.app.json. In a full run (no scope, no --base) an entry
 * that matches fewer findings than its count also fails; a scoped run skips
 * that check, since it cannot see the entries outside its scope.
 * Tests: node --test scripts/validate-i18n.spec.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { findUnfilledLabels } from './validate-i18n-labels.mjs';

const ROOT = process.cwd();
const LIBS_DIR = join(ROOT, 'libs');
const APP_DIR = join(ROOT, 'apps/chat/src');
const APP = 'chat';

/* Generated client and pure-logic libs render no text. */
const SKIPPED_LIBS = new Set(['chat-api-client']);

const args = process.argv.slice(2);
const isJson = args.includes('--json');
const isCheck = args.includes('--check');
const baseIndex = args.indexOf('--base');
const base = baseIndex === -1 ? null : args[baseIndex + 1];
const scopeFilter = args.filter(
  (arg, i) =>
    !arg.startsWith('--') && (baseIndex === -1 || i !== baseIndex + 1),
);

/* Props and attributes whose value a user reads or hears. */
const TEXT_ATTRS = [
  'title',
  'aria-label',
  'aria-description',
  'aria-roledescription',
  'aria-valuetext',
  'placeholder',
  'alt',
  'label',
  'tooltip',
  'ariaLabel',
  'description',
  'message',
  'caption',
  'emptyText',
  'emptyStateText',
  'confirmLabel',
  'cancelLabel',
  'heading',
  'subtitle',
];
const LITERAL_ATTR_RE = new RegExp(
  `(?:^|\\s)(${TEXT_ATTRS.join('|')})=(?:"([^"]*[A-Za-z][^"]*)"|\\{\\s*(['"\`])([^'"\`]*[A-Za-z][^'"\`]*)\\3\\s*\\})`,
  'g',
);
/* `{'Save'}` / `{"Save"}` as a JSX child. */
const JSX_STRING_CHILD_RE = />\s*\{\s*(['"`])([^'"`]*[A-Za-z][^'"`]*)\1\s*\}/g;
/*
 * `>Save</`, `>Save {` or `} items <`. A `<` glued to a word (`Promise<T>`) is
 * a generic, not JSX, and `=>` is an arrow, not a tag end.
 */
const JSX_INLINE_TEXT_RE =
  /(?:(?<!=)>|\})([^<>{}]*[A-Za-z][^<>{}]*?)(?=<\/|\s*\{|\s+<)/g;
const RAW_KEY_RE = /\bt\(\s*['"`]/g;
/*
 * App only: `message: 'Name must not be blank.'` in an object (a label map,
 * an error, a notification). In a lib the same shape is an English default.
 */
const LITERAL_TEXT_FIELD_RE = new RegExp(
  `(?:^|[\\s{,])(${TEXT_ATTRS.filter((a) => !a.includes('-')).join('|')}|text|errorMessage|[a-z]\\w*(?:Label|Title|Text|Message|Placeholder|Tooltip))\\s*:\\s*(['"\`])([A-Z][^'"\`]*\\s[^'"\`]*)\\2`,
  'g',
);
const I18N_IMPORT_RE = /from\s+['"](react-i18next|i18next)['"]/;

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
      /\.(tsx|ts)$/.test(entry) &&
      !/\.(spec|test|stories)\.[jt]sx?$/.test(entry) &&
      !entry.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out;
};

const changedFiles = () => {
  if (!base) return null;
  const run = (gitArgs) =>
    execFileSync('git', gitArgs, { encoding: 'utf8' }).split('\n');
  return new Set(
    [
      ...run(['diff', '--name-only', `${base}...HEAD`]),
      ...run(['diff', '--name-only', 'HEAD']),
    ]
      .filter(Boolean)
      .map((file) => join(ROOT, file)),
  );
};

/* Blanks comments but keeps their newlines, so line numbers stay exact. */
const stripComments = (text) =>
  text.replace(
    /\/\*[\s\S]*?\*\/|(^|[^:'"`])\/\/[^\n]*/g,
    (c, prefix = '') => prefix + c.slice(prefix.length).replace(/[^\n]/g, ' '),
  );

/* Text a person reads: has a letter, is not an identifier, path, class list or entity. */
const isProse = (raw) => {
  const text = raw.trim();
  if (!/[A-Za-z]/.test(text)) return false;
  if (/^&[a-z]+;$/.test(text)) return false;
  if (/^[\w.-]+$/.test(text) && !/^[A-Z][a-z]+$/.test(text)) return false;
  /* Code fragments: template literals, interpolation, operators, calls. */
  if (/[=;()[\]`$"|]|^\s*[.:,&?]/.test(text)) return false;
  if (/^[a-z]+(-[a-z0-9]+)+(\s+[a-z]+(-[a-z0-9]+)*)*$/.test(text)) return false;
  return true;
};

/* A line holding only prose between JSX lines (multi-line text children). */
const isStandaloneJsxText = (lines, index) => {
  const text = lines[index].trim();
  if (!/^[A-Z][^{}<>=;`'"]*[A-Za-z.!?:…)]$/.test(text) || !/\s/.test(text))
    return false;
  const previous = lines
    .slice(0, index)
    .reverse()
    .find((line) => line.trim() !== '');
  const next = lines.slice(index + 1).find((line) => line.trim() !== '');
  return (
    previous != null &&
    /(>|\})\s*$/.test(previous) &&
    next != null &&
    /^\s*(<|\{)/.test(next)
  );
};

const scanFile = (file, text, isApp, findings) => {
  const lines = stripComments(text).split('\n');
  const push = (line, signal, detail) =>
    findings.push({ file, line, signal, detail: detail.trim().slice(0, 80) });

  if (!isApp && I18N_IMPORT_RE.test(text)) {
    push(
      text.split('\n').findIndex((l) => I18N_IMPORT_RE.test(l)) + 1,
      'i18n-in-lib',
      'imports react-i18next / i18next',
    );
  }

  lines.forEach((lineText, index) => {
    const line = index + 1;
    const isTsx = file.endsWith('.tsx');

    if (isApp) {
      for (const match of lineText.matchAll(RAW_KEY_RE)) {
        push(line, 'raw-translation-key', lineText.slice(match.index));
      }
      for (const match of lineText.matchAll(LITERAL_TEXT_FIELD_RE)) {
        if (!match[3].includes('${')) {
          push(line, 'literal-text-field', `${match[1]}: '${match[3]}'`);
        }
      }
    }
    if (!isTsx) return;

    for (const match of lineText.matchAll(LITERAL_ATTR_RE)) {
      const value = match[2] ?? match[4];
      /* A template built from props (`${labels.x} ${n}`) is not a literal. */
      if (!value.includes('${')) {
        push(line, 'literal-text-attr', `${match[1]}="${value}"`);
      }
    }
    for (const match of lineText.matchAll(JSX_STRING_CHILD_RE)) {
      if (isProse(match[2])) push(line, 'jsx-literal-text', match[2]);
    }
    /* Skip TS type positions (`FC<Props>`, `Record<A, B>`), which share `<…>`. */
    if (
      !/^\s*(import|export\s+(type|interface)|type\s|interface\s)/.test(
        lineText,
      )
    ) {
      for (const match of lineText.matchAll(JSX_INLINE_TEXT_RE)) {
        /* Inside a quoted string (`'Version {version} is …'`), not JSX. */
        const quotesBefore = (
          lineText.slice(0, match.index).match(/['"`]/g) ?? []
        ).length;
        if (quotesBefore % 2 === 1) continue;
        if (isProse(match[1]) && /\s|^[A-Z]/.test(match[1].trim())) {
          push(line, 'jsx-literal-text', match[1]);
        }
      }
    }
    if (isStandaloneJsxText(lines, index)) {
      push(line, 'jsx-literal-text', lineText);
    }
  });
};

const libs = readdirSync(LIBS_DIR).filter(
  (lib) =>
    !SKIPPED_LIBS.has(lib) &&
    existsSync(join(LIBS_DIR, lib, 'src')) &&
    (scopeFilter.length === 0 || scopeFilter.includes(lib)),
);
const isAppInScope = scopeFilter.length === 0 || scopeFilter.includes(APP);
const appFiles = walk(APP_DIR);
const onlyFiles = changedFiles();
const report = [];

const collect = (scope, findings) => {
  const scoped = onlyFiles
    ? findings.filter((f) => onlyFiles.has(f.file))
    : findings;
  for (const finding of scoped) {
    report.push({
      scope,
      ...finding,
      file: relative(ROOT, finding.file).split(sep).join('/'),
    });
  }
};

for (const lib of libs) {
  const files = walk(join(LIBS_DIR, lib, 'src'));
  const findings = [];
  for (const file of files) {
    scanFile(file, readFileSync(file, 'utf8'), false, findings);
  }
  collect(lib, findings);
}

const EN_JSON = join(APP_DIR, 'i18n/locales/en.json');

const flattenMessages = (obj, prefix = '', out = {}) => {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object') {
      flattenMessages(value, path, out);
    } else {
      out[path] = value;
    }
  }
  return out;
};

/* i18next plural forms of one key (`x_one` / `x_other`) share text by design. */
const pluralBase = (key) => key.replace(/_(zero|one|two|few|many|other)$/, '');

/*
 * The same English text under two keys of en.json. With --base, only groups
 * with a key the branch added — old duplicates do not block a review.
 */
const scanDuplicateMessages = (findings) => {
  const text = readFileSync(EN_JSON, 'utf8');
  const messages = flattenMessages(JSON.parse(text));
  let baseKeys = null;
  if (base) {
    try {
      const baseText = execFileSync(
        'git',
        ['show', `${base}:apps/chat/src/i18n/locales/en.json`],
        { encoding: 'utf8' },
      );
      baseKeys = new Set(Object.keys(flattenMessages(JSON.parse(baseText))));
    } catch {
      baseKeys = new Set();
    }
  }
  const byText = new Map();
  for (const [key, value] of Object.entries(messages)) {
    byText.set(value, [...(byText.get(value) ?? []), key]);
  }
  for (const [value, keys] of byText) {
    const distinct = [...new Set(keys.map(pluralBase))];
    if (distinct.length < 2) continue;
    if (baseKeys && keys.every((key) => baseKeys.has(key))) continue;
    const line =
      text.split('\n').findIndex((l) => l.includes(JSON.stringify(value))) + 1;
    findings.push({
      file: EN_JSON,
      line,
      signal: 'duplicate-translation-value',
      detail: `${JSON.stringify(value)}: ${distinct.join(', ')}`,
    });
  }
};

if (isAppInScope) {
  const findings = [];
  for (const file of appFiles) {
    scanFile(file, readFileSync(file, 'utf8'), true, findings);
  }
  try {
    findings.push(...findUnfilledLabels(ROOT, { isStrict: isCheck }));
  } catch (error) {
    console.error(`\ni18n validation failed: ${error.message}\n`);
    process.exit(1);
  }
  collect(`apps/${APP}`, findings);
  /* Collected outside `collect`'s changed-file filter: en.json is one file. */
  const duplicates = [];
  scanDuplicateMessages(duplicates);
  for (const finding of duplicates) {
    report.push({
      scope: `apps/${APP}`,
      ...finding,
      file: relative(ROOT, finding.file).split(sep).join('/'),
    });
  }
}

const ALLOWLIST = join(ROOT, 'scripts', 'i18n.allow.json');

/*
 * An entry names a finding without its line, which moves on every edit. A
 * duplicate's detail lists its keys, so a new key with the same text is new.
 */
const findingId = ({ signal, file, detail }) => `${signal} ${file} ${detail}`;

const HOW_TO_FIX = `
Fix each one per .claude/rules/all-tsx.md "User-visible strings go through i18n":
  lib text            → a *Labels field with an English default, threaded to the component
  lib label unfilled  → the app sets it at that site with t(); type a full set with AppFilledLabels
  app text / raw key  → t(<Namespace>I18nKeys.<Member>) plus the en.json entry
  duplicate en.json   → reuse ButtonsI18nKeys or the existing key
A second site with the same finding needs "count" on its entry, not a second entry.
Add it to scripts/i18n.allow.json with a reason only when it is not a defect:
text a user never sees (test id, log, URL, code), a brand name (DIAL),
a machine-facing error read by an integrator, a label the app fills under
another name or a component the app never renders, or a context-specific
word whose translation can differ by place (a filter "Shared" vs a folder
"Shared") — never a generic button or action label.`;

const check = () => {
  const { entries = [] } = existsSync(ALLOWLIST)
    ? JSON.parse(readFileSync(ALLOWLIST, 'utf8'))
    : {};
  /* One entry approves `count` occurrences, not every later one with its id. */
  const allowed = new Map();
  const errors = [];
  for (const entry of entries) {
    const id = findingId(entry);
    if (!entry.reason?.trim()) {
      errors.push(`allowlist entry has no reason: ${id}`);
    }
    const count = entry.count ?? 1;
    if (!Number.isInteger(count) || count < 1) {
      errors.push(`allowlist entry count is not a positive integer: ${id}`);
    }
    allowed.set(id, (allowed.get(id) ?? 0) + count);
  }
  const used = new Map();
  const fresh = report.filter((finding) => {
    const id = findingId(finding);
    const seen = used.get(id) ?? 0;
    if (seen >= (allowed.get(id) ?? 0)) return true;
    used.set(id, seen + 1);
    return false;
  });
  for (const f of fresh) {
    errors.push(`${f.file}:${f.line}  ${f.signal}  ${f.detail}`);
  }
  const isFullRun = scopeFilter.length === 0 && !base;
  if (isFullRun) {
    for (const [id, count] of allowed) {
      const matched = used.get(id) ?? 0;
      if (matched === 0) {
        errors.push(`allowlist entry matches nothing — remove it: ${id}`);
      } else if (matched < count) {
        errors.push(
          `allowlist entry allows ${count} but matches ${matched} — lower its count: ${id}`,
        );
      }
    }
  }
  if (errors.length > 0) {
    console.error(
      `\ni18n validation failed (${errors.length} problem(s)):\n\n${errors
        .map((e) => `  ${e}`)
        .join('\n')}\n${HOW_TO_FIX}\n`,
    );
    process.exit(1);
  }
  console.log(
    `i18n validation passed (${report.length} finding(s), all in scripts/i18n.allow.json).`,
  );
};

if (isCheck) {
  check();
} else if (isJson) {
  console.log(JSON.stringify(report, null, 2));
} else if (report.length === 0) {
  console.log('No candidates.');
} else {
  const bySignal = new Map();
  for (const f of report) {
    bySignal.set(f.signal, [...(bySignal.get(f.signal) ?? []), f]);
  }
  for (const [signal, items] of bySignal) {
    console.log(`\n## ${signal} (${items.length})`);
    for (const f of items) console.log(`${f.file}:${f.line}  ${f.detail}`);
  }
  const perScope = report.reduce(
    (acc, f) => ({ ...acc, [f.scope]: (acc[f.scope] ?? 0) + 1 }),
    {},
  );
  console.log('\n## per scope');
  for (const [scope, count] of Object.entries(perScope).sort(
    (a, b) => b[1] - a[1],
  )) {
    console.log(`${String(count).padStart(4)}  ${scope}`);
  }
}
