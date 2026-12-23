#!/usr/bin/env node
/*
 * Lists added diff lines that look like a UI-kit adoption case, grouped by
 * signal. It only finds candidates — every hit still has to be read in
 * context and checked against the kit API (see SKILL.md).
 *
 *   node .claude/skills/ui-kit-review/scan-diff.mjs              # working tree vs HEAD
 *   node .claude/skills/ui-kit-review/scan-diff.mjs --base origin/development
 *   node .claude/skills/ui-kit-review/scan-diff.mjs --base origin/development --head <rev>
 *   node .claude/skills/ui-kit-review/scan-diff.mjs --pr 1234    # needs `gh`; fetches the PR head
 *   node .claude/skills/ui-kit-review/scan-diff.mjs --all        # every tracked file at HEAD
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const KIT_CSS = 'node_modules/@epam/ai-dial-ui-kit/dist/index.css';

/*
 * Legacy `Dial*` names that are not superseded components: data types, enums
 * and the 1.0 components that still have no 2.0 replacement.
 */
const LEGACY_ALLOWLIST = new Set([
  'DialItemType',
  'DialFile',
  'DialFileNodeType',
  'DialPagination',
  'DialFileName',
  'DialInputPopup',
  /* File-manager data types. */
  'DialCopiedItem',
  'DialDeletedItem',
  'DialUploadFileItem',
  'DialFilePermission',
]);

/*
 * Files whose custom typography is an accepted exception: the 404 hero numeral
 * is larger than the kit's biggest step (`dial-display1-text`, 32/48), and the
 * welcome greeting is light 36px (`font-light text-4xl`) while every kit
 * display step is semibold.
 */
const TYPOGRAPHY_EXEMPT_PATHS = [
  /^apps\/chat\/src\/pages\/NotFound\//,
  /^apps\/chat\/src\/components\/NewConversationComposer\/NewConversationComposer\.tsx$/,
];

const SOURCE = 'source';
const SPEC = 'spec';

const SIGNALS = [
  {
    id: 'legacy-dial-component',
    scope: SOURCE,
    /*
     * A JSX tag (not a `Promise<DialX>` generic) or a bare name inside a
     * multi-line import list.
     */
    re: /(?:^|[\s({])<(Dial[A-Z]\w*)[\s/>]|^\s*(Dial[A-Z]\w*),?\s*$/,
    hint: '1.0 kit component — confirm a 2.0 replacement via MCP (searchEntity shows "Use instead")',
    /* Generated API DTOs (`DialToolsetDto`) are not 1.0 components. */
    skip: (line, match) => {
      const name = match[1] ?? match[2];
      return (
        LEGACY_ALLOWLIST.has(name) ||
        /Dto$/.test(name) ||
        /DialFileManager|DialFoldersTree/.test(line)
      );
    },
  },
  {
    id: 'error-text-markup',
    scope: SOURCE,
    re: /dial-(tiny|caption)-text[^'"`]*\btext-error\b|\btext-error\b[^'"`]*dial-(tiny|caption)-text/,
    hint: 'hand-rolled ErrorText (`dial-tiny-text text-error`)',
  },
  {
    id: 'caption-text-markup',
    scope: SOURCE,
    re: /dial-tiny-text[^'"`]*\btext-secondary\b|\btext-secondary\b[^'"`]*dial-tiny-text/,
    hint: 'hand-rolled CaptionText (`dial-tiny-text text-secondary`) — skip if a *ClassName prop default',
  },
  {
    id: 'error-text-wiring',
    scope: SOURCE,
    re: /<(ErrorText|CaptionText)\b/,
    hint: 'no live-region role since kit 0.16 — needs id + aria-describedby, or a pre-mounted alert/status region',
    /*
     * `announce` renders the kit's always-mounted LiveRegion around the text,
     * and usually sits on a later line of the tag.
     */
    skip: (line, match, tag) => /\bannounce=/.test(tag),
  },
  {
    id: 'alert-role-assumption',
    scope: SPEC,
    re: /getByRole\(\s*['"]alert['"]|role:\s*['"]alert['"]/,
    hint: 'test may assume ErrorText/CaptionText renders role="alert"',
  },
  {
    id: 'live-region',
    scope: SOURCE,
    re: /role=["'](alert|status)["']|aria-live=/,
    hint: 'conditionally mounted live regions announce unreliably; check it is mounted before its text',
  },
  {
    id: 'raw-control',
    scope: SOURCE,
    re: /<(button|select|textarea|mark)\b|<input\b[^>]*type=["'](checkbox|radio|range)["']/,
    hint: 'raw control — Button/IconButton/LinkButton, Select, Textarea, Checkbox, Radio, Slider, Highlight',
  },
  {
    id: 'hand-rolled-table',
    scope: SOURCE,
    re: /<table\b|aria-sort=|role=["'](grid|table|columnheader)["']/,
    hint: 'native or ARIA table — Grid (sorting, empty state, GridAppearance.Chat); a static read-only table may stay native',
  },
  {
    id: 'loading-placeholder',
    scope: SOURCE,
    re: /\banimate-(spin|pulse)\b/,
    hint: 'Spinner / Skeleton',
  },
  {
    id: 'hand-rolled-popover',
    scope: SOURCE,
    /*
     * Document/window listeners only: `getBoundingClientRect` is nearly always
     * measurement (virtualization, scroll, celebration animation) and buried
     * every real hit in a whole-repo audit.
     */
    re: /(?:document|window)\.addEventListener\(\s*['"](pointerdown|mousedown|keydown)['"]/,
    hint: 'outside-click / Escape / manual positioning — Dropdown (renderOverlay), Popup, InteractiveTooltip',
  },
  {
    id: 'widget-role',
    scope: SOURCE,
    re: /role=["'](tablist|tab|tooltip|switch|progressbar|meter|dialog|menu)["']/,
    hint: 'widget role on custom markup — Tabs, Tooltip, Switch, ProgressBar, Popup, Dropdown',
  },
  {
    id: 'inline-width-bar',
    scope: SOURCE,
    re: /style=\{\{\s*width:\s*`?\$?\{?[^}]*%/,
    hint: 'track/fill bar — ProgressBar (role is fixed to progressbar)',
  },
  {
    id: 'state-screen-layout',
    scope: SOURCE,
    re: /size-full[^'"`]*items-center[^'"`]*justify-center|justify-center[^'"`]*size-full/,
    hint: 'centred full-area state — StateScreen (full screen only) or NoDataContent / ErrorMessageNotification',
  },
  {
    id: 'notification-markup',
    scope: SOURCE,
    re: /rounded-xl[^'"`]*bg-layer-sunken[^'"`]*p-3|Icon(AlertTriangle|AlertCircle|InfoCircle)Filled/,
    hint: 'section-message look-alike — Notification / *MessageNotification',
  },
];

/*
 * Typography must come from the kit's `dial-*-text` scale only. A stylesheet
 * may still declare what `.claude/rules/libs.md` allows: a caller-driven var
 * with no fallback or an `inherit` fallback, plain `inherit`, and `em`-relative
 * sizing (the pseudo-element glyph case, which needs its own comment). A var
 * with any other fallback (`var(--x, 14px)`) is reported.
 */
const isAllowedTypographyValue = (value) =>
  /^var\(--[\w-]+(,\s*inherit)?\)$/.test(value) ||
  value === 'inherit' ||
  /^[\d.]+em$/.test(value);

const CUSTOM_TYPOGRAPHY_SIGNALS = [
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
    re: /\b(fontSize|lineHeight|fontWeight|fontFamily|letterSpacing)\s*:(?!\s*(?:string|number)\b)/,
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

const readKitTypography = () => {
  if (!existsSync(KIT_CSS)) {
    return null;
  }
  const css = readFileSync(KIT_CSS, 'utf8');
  return new Set(
    [...css.matchAll(/\.(dial-[a-z0-9-]+-text)\b/g)].map((m) => m[1]),
  );
};

const parseArgs = (argv) => {
  const args = { base: null, head: null, pr: null, all: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--base') args.base = argv[(i += 1)];
    else if (argv[i] === '--head') args.head = argv[(i += 1)];
    else if (argv[i] === '--pr') args.pr = argv[(i += 1)];
    else if (argv[i] === '--all') args.all = true;
  }
  return args;
};

const GIT_OPTIONS = { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 };

/*
 * A PR is scanned as `--base origin/<base> --head <head sha>`: `gh` names the
 * two refs and `git fetch` brings the head commit in, so the loading checks
 * read unchanged lines at the PR head exactly as `--base` reads them at HEAD.
 */
const resolvePullRequest = (args) => {
  if (!args.pr) return args;
  const { baseRefName, headRefOid } = JSON.parse(
    execFileSync(
      'gh',
      ['pr', 'view', args.pr, '--json', 'baseRefName,headRefOid'],
      GIT_OPTIONS,
    ),
  );
  execFileSync(
    'git',
    ['fetch', '--quiet', 'origin', baseRefName, `pull/${args.pr}/head`],
    { ...GIT_OPTIONS, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  return { ...args, base: `origin/${baseRefName}`, head: headRefOid };
};

const readDiff = ({ base, head, all }) => {
  const options = GIT_OPTIONS;
  if (all) {
    /* HEAD against the empty tree reports every tracked line as added. */
    const emptyTree = execFileSync(
      'git',
      ['hash-object', '-t', 'tree', '--stdin'],
      { ...options, input: '' },
    ).trim();
    return execFileSync(
      'git',
      ['diff', '--unified=0', emptyTree, 'HEAD'],
      options,
    );
  }
  const range = base ? [`${base}...${head ?? 'HEAD'}`] : ['HEAD'];
  return execFileSync('git', ['diff', '--unified=0', ...range], options);
};

const isReviewedFile = (path) =>
  /^(apps\/[^/]+|libs\/[^/]+)\/src\/.*\.(tsx?|s?css)$/.test(path) &&
  !/\/(dist|out-tsc)\//.test(path) &&
  !path.startsWith('apps/chat-api/');

const isSpecFile = (path) =>
  /\/tests\/|\.spec\.|\.stories\.|\/mocks\//.test(path);

const isCommentLine = (text) => /^\s*(\/\/|\/\*|\*|\{\/\*)/.test(text);

/*
 * An empty state, a length check that decides it, and the loading gate that
 * must sit beside them (`.claude/rules/loading-skeleton.md`).
 */
const EMPTY_STATE_RE =
  /<(?:NoDataContent|PanelEmptyState)\b|\b(?:empty|noResults|noData)\w*Label\b/;
const LENGTH_ZERO_RE =
  /\.length\s*===\s*0|!\s*[\w.?]+(?:\?\.|\.)length\b|\.length\s*<\s*1/;
const LOADING_GATE_RE =
  /\bis\w*(?:Loading|Fetching|Pending)\w*\b|\bshowContent\b/;
/* `if (isLoading) { return … }` earlier in the same render gates what follows. */
const LOADING_EARLY_RETURN_RE =
  /if\s*\([^)]*\b(?:is\w*(?:Loading|Fetching|Pending)\w*|showSkeleton|showPlaceholder)\b[^)]*\)\s*\{?\s*return\b/;
/* Loading states that skip the skeleton (`.claude/rules/loading-skeleton.md`). */
const LOADING_WORD_RE = /\bis\w*(?:Loading|Fetching|Pending)\w*\b|\bloading\b/;
/* A timed skeleton within 60 lines usually belongs to the same surface. */
const TIMED_SKELETON_RE = /\buseSkeletonTiming\b|\bSkeletonShimmer\b/;
const NOTHING_WHILE_LOADING_RE =
  /\bif\s*\(\s*(?:props\.)?is\w*Loading\w*\s*\)\s*\{?\s*return\s+null\b|\bis\w*Loading\w*\s*\?\s*null\b|!\s*(?:props\.)?is\w*Loading\w*\s*&&\s*[(<]/;
const OVERLAY_RE =
  /<(?:Dropdown|Popup|BottomSheet|Popover|Menu)\b|\brenderOverlay\b/;
const SKELETON_SHORTCUT_RE = /\b(?:paragraph|showTitle|avatar|color)=/;

/*
 * Returns a reader for whole files at the revision the diff's `+` lines come
 * from, so a check can read the unchanged lines around an added one at the
 * same line numbers: the working tree for the default diff, `--head` (the
 * fetched PR head under `--pr`, otherwise `HEAD`) for `--base` and `--all`.
 */
const createFileReader = ({ base, head, all }) => {
  const cache = new Map();
  const read = (path) => {
    if (base || all) {
      try {
        return execFileSync('git', ['show', `${head ?? 'HEAD'}:${path}`], {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore'],
        });
      } catch {
        return null;
      }
    }
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  };
  return (path) => {
    if (!cache.has(path)) cache.set(path, read(path)?.split('\n') ?? null);
    return cache.get(path);
  };
};

/** Yields `{ path, line, text }` for every added line of a reviewed file. */
const addedLines = function* (diff) {
  let path = null;
  let line = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) {
      const target = raw.slice(4).replace(/^b\//, '');
      path = target === '/dev/null' ? null : target;
      continue;
    }
    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      line = Number(hunk[1]);
      continue;
    }
    if (path == null || !isReviewedFile(path)) continue;
    if (raw.startsWith('+')) {
      yield { path, line, text: raw.slice(1) };
      line += 1;
    } else if (!raw.startsWith('-') && !raw.startsWith('\\')) {
      line += 1;
    }
  }
};

/** Joins an added line with the consecutive added lines after it, up to the end of its JSX tag. */
const jsxTagText = (lines, index) => {
  const { path, line } = lines[index];
  let text = '';
  for (let i = index; i < lines.length && i < index + 12; i += 1) {
    const next = lines[i];
    if (next.path !== path || next.line !== line + (i - index)) break;
    text += `${next.text}\n`;
    if (/\/?>\s*$/.test(next.text)) break;
  }
  return text;
};

const scan = (diff, typography, readFileLines) => {
  const hits = new Map();
  const add = (id, hint, entry) => {
    if (!hits.has(id)) hits.set(id, { hint, entries: [] });
    hits.get(id).entries.push(entry);
  };

  const lines = [...addedLines(diff)];
  let lastGateHit = null;
  for (const [index, { path, line, text }] of lines.entries()) {
    if (isCommentLine(text)) continue;
    const isSpec = isSpecFile(path);
    const entry = `${path}:${line}  ${text.trim().slice(0, 140)}`;

    const nearby = (from, to) =>
      lines
        .slice(Math.max(0, index + from), index + to)
        .filter((other) => other.path === path)
        .map((other) => other.text)
        .join('\n');

    /*
     * A literal fake-timer advance in a spec that also deals with a skeleton:
     * the delay and minimum duration are kit constants, never numbers.
     */
    if (
      isSpec &&
      /advanceTimersByTime(?:Async)?\(\s*(?!1\s*\))\d/.test(text) &&
      /skeleton/i.test(nearby(-40, 40))
    ) {
      add(
        'hardcoded-skeleton-timing',
        'literal timer value in a skeleton test — import SKELETON_DELAY_MS / SKELETON_MIN_DURATION_MS from the kit',
        entry,
      );
    }

    /* A timer next to loading state is usually a hand-rolled skeleton delay. */
    if (
      !isSpec &&
      /\bsetTimeout\(/.test(text) &&
      /skeleton|\bis(?:Loading|Fetching|Pending)\b/i.test(nearby(-8, 8))
    ) {
      add(
        'hand-rolled-loading-timer',
        'setTimeout beside loading state — use useSkeletonTiming for the show delay and minimum display time',
        entry,
      );
    }

    for (const signal of SIGNALS) {
      if ((signal.scope === SPEC) !== isSpec) continue;
      const match = text.match(signal.re);
      if (match && !signal.skip?.(text, match, jsxTagText(lines, index))) {
        add(signal.id, signal.hint, entry);
      }
    }

    if (isSpec) continue;

    /*
     * Unchanged lines count too: a gate or a timed skeleton may sit outside
     * the hunk. The file is read only for a line a loading check looks at.
     */
    const fileWindow = (from, to) => {
      const fileLines = readFileLines(path);
      return fileLines
        ? fileLines.slice(Math.max(0, line - 1 + from), line + to).join('\n')
        : nearby(from, to + 1);
    };
    const wholeFile = () => readFileLines(path)?.join('\n') ?? nearby(-40, 40);
    const isNearTimedSkeleton = () =>
      TIMED_SKELETON_RE.test(fileWindow(-60, 60));

    if (
      /<Spinner\b/.test(text) &&
      LOADING_WORD_RE.test(fileWindow(-8, 8)) &&
      !isNearTimedSkeleton()
    ) {
      add(
        'spinner-for-loading',
        'Spinner beside loading state — a skeleton when it replaces server data; keep it for action progress (submit, upload, refresh button), a whole-route load or a viewer boot',
        entry,
      );
    }

    if (NOTHING_WHILE_LOADING_RE.test(text) && !isNearTimedSkeleton()) {
      add(
        'nothing-while-loading',
        'renders nothing while loading — a content-sized container collapses, then jumps; draw a skeleton in the same slot unless something else holds the space',
        entry,
      );
    }

    if (/fallback=\{null\}/.test(text) && OVERLAY_RE.test(wholeFile())) {
      add(
        'null-fallback-in-overlay',
        'Suspense fallback={null} in a file with a popup/dropdown — the open surface is 0 px high until the chunk loads; reuse the panel skeleton as the fallback',
        entry,
      );
    }

    if (
      /<Skeleton\b/.test(text) &&
      SKELETON_SHORTCUT_RE.test(jsxTagText(lines, index))
    ) {
      add(
        'non-compliant-skeleton',
        'Skeleton with paragraph/showTitle/avatar/color — rebuild from explicit bars under one SkeletonShimmer per the kit guide (getEntityDetails("skeleton"))',
        entry,
      );
    }

    if (lastGateHit !== `${path}:${line - 1}` && EMPTY_STATE_RE.test(text)) {
      if (
        LENGTH_ZERO_RE.test(fileWindow(-6, 6)) &&
        !LOADING_GATE_RE.test(fileWindow(-6, 6)) &&
        !LOADING_EARLY_RETURN_RE.test(fileWindow(-40, 0)) &&
        LOADING_GATE_RE.test(wholeFile())
      ) {
        /* A multi-line tag matches on consecutive lines; report it once. */
        lastGateHit = `${path}:${line}`;
        add(
          'missing-loading-gate',
          'empty state decided by a length check with no loading gate beside it — it shows "no results" before the data; gate it on the loading flag, or on showContent under useSkeletonTiming',
          entry,
        );
      }
    }
    const typographySignals = TYPOGRAPHY_EXEMPT_PATHS.some((re) =>
      re.test(path),
    )
      ? []
      : CUSTOM_TYPOGRAPHY_SIGNALS;
    for (const signal of typographySignals) {
      const match = signal.test(path) && text.match(signal.re);
      if (match && !signal.allow?.(match)) {
        add(
          signal.id,
          signal.hint,
          match[1] ? `${entry}  [${match[1]}]` : entry,
        );
      }
    }

    if (/\brenderOverlay=/.test(text) && !/overlayRole=/.test(nearby(-25, 5))) {
      add(
        'dropdown-overlay-role',
        'renderOverlay without overlayRole — the overlay is role="menu"; set DropdownOverlayRole.Dialog (+ overlayAriaLabel) or None unless it holds only menu items',
        entry,
      );
    }

    if (
      /<Spinner\b/.test(text) &&
      !/ariaLabel=|aria-hidden/.test(jsxTagText(lines, index)) &&
      !/aria-hidden/.test(nearby(-2, 0))
    ) {
      add(
        'spinner-name',
        'Spinner without ariaLabel announces English "Loading" — pass ariaLabel from a *Labels prop, or wrap it in <span aria-hidden> inside an already named element',
        entry,
      );
    }

    if (
      /<Icon[A-Z]\w*/.test(text) &&
      !/<Icon\w*Filled\b/.test(text) &&
      text.includes('/>') &&
      !/stroke=|\.\.\.BASE_/.test(text)
    ) {
      add(
        'icon-stroke',
        'Tabler icon without stroke={DIAL_KIT_ICON_STROKE} (filled glyphs and 48px+ empty-state art are exempt)',
        entry,
      );
    }

    if (typography) {
      for (const [, name] of text.matchAll(/\b(dial-[a-z0-9-]+-text)\b/g)) {
        if (!name.startsWith('dial-kit-') && !typography.has(name)) {
          add(
            'unknown-typography',
            'not a class in the installed kit CSS — it compiles to nothing (unless it is a lib-owned public class)',
            `${entry}  [${name}]`,
          );
        }
      }
    }
  }
  return hits;
};

const main = () => {
  const args = resolvePullRequest(parseArgs(process.argv.slice(2)));
  const typography = readKitTypography();
  const hits = scan(readDiff(args), typography, createFileReader(args));

  if (typography == null) {
    console.log(`! ${KIT_CSS} not found — typography check skipped\n`);
  }
  if (hits.size === 0) {
    console.log('No UI-kit signals in the added lines.');
    return;
  }
  for (const [id, { hint, entries }] of hits) {
    console.log(`## ${id} (${entries.length}) — ${hint}`);
    for (const entry of entries) console.log(`  ${entry}`);
    console.log('');
  }
};

main();
