#!/usr/bin/env node
/*
 * Lists surfaces in apps/chat and libs/* that probably load server data
 * without a timed skeleton. It only finds candidates — every hit still has
 * to be read in context and classified (see SKILL.md).
 *
 *   node .claude/skills/loading-skeleton/scan.mjs                     # apps/chat + all libs
 *   node .claude/skills/loading-skeleton/scan.mjs catalog chat        # lib folders, `chat` = apps/chat
 *   node .claude/skills/loading-skeleton/scan.mjs --base origin/development   # changed files only
 *   node .claude/skills/loading-skeleton/scan.mjs --json
 *
 * Tests: node --test .claude/skills/loading-skeleton/scan.spec.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/* The repository root, so the scan reads the same tree from any working
 * directory; a directory outside git (the spec's fixture tree) is its own root. */
const resolveRoot = () => {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return process.cwd();
  }
};

const ROOT = resolveRoot();

/* `chat-api-client` renders nothing; `celebrations` is decorative artwork. */
const SKIPPED_PROJECTS = new Set(['chat-api-client', 'celebrations']);

const args = process.argv.slice(2);
const isJson = args.includes('--json');
const baseIndex = args.indexOf('--base');
const base = baseIndex === -1 ? null : args[baseIndex + 1];
const projectFilter = new Set(
  args.filter(
    (arg, i) =>
      !arg.startsWith('--') && (baseIndex === -1 || i !== baseIndex + 1),
  ),
);

const LOADING_WORD_RE = /\bis\w*(?:Loading|Fetching|Pending)\w*\b|\bloading\b/;
const TIMED_SKELETON_RE = /\buseSkeletonTiming\b|\bSkeletonShimmer\b/;
const OVERLAY_RE =
  /<(?:Dropdown|Popup|BottomSheet|Popover|Menu)\b|\brenderOverlay\b/;
const EMPTY_STATE_RE =
  /<(?:NoDataContent|PanelEmptyState)\b|\b(?:empty|noResults|noData)\w*Label\b/;
const LENGTH_ZERO_RE =
  /\.length\s*===\s*0|!\s*[\w.?]+(?:\?\.|\.)length\b|\.length\s*<\s*1/;
const GATE_RE = /\bis\w*(?:Loading|Fetching|Pending)\w*\b|\bshowContent\b/;
/* `if (isLoading) { return … }` earlier in the same render gates what follows. */
const EARLY_RETURN_GATE_RE =
  /if\s*\([^)]*\b(?:is\w*(?:Loading|Fetching|Pending)\w*|showSkeleton|showPlaceholder)\b[^)]*\)\s*\{?\s*return\b/;

const SIGNALS = {
  'spinner-for-loading': {
    hint: 'a Spinner stands in for loading state — use a skeleton when it replaces server data; keep it for action progress (submit, upload, refresh button) or a whole-route load',
    test: ({ text, nearby, isNearTimedSkeleton }) =>
      !isNearTimedSkeleton() &&
      /<Spinner\b/.test(text) &&
      LOADING_WORD_RE.test(nearby(-8, 8)),
  },
  'nothing-while-loading': {
    hint: 'renders nothing while loading — a content-sized container collapses and then jumps; draw a skeleton in the same slot',
    test: ({ text, isNearTimedSkeleton }) =>
      !isNearTimedSkeleton() &&
      (/\bif\s*\(\s*(?:props\.)?is\w*Loading\w*\s*\)\s*\{?\s*return\s+null\b/.test(
        text,
      ) ||
        /\bis\w*Loading\w*\s*\?\s*null\b/.test(text) ||
        /!\s*(?:props\.)?is\w*Loading\w*\s*&&\s*[(<]/.test(text)),
  },
  'empty-before-loaded': {
    hint: 'empty state derived from length with no loading gate nearby — it flashes "no results" before the data; gate it on the loading flag (or showContent)',
    test: ({ text, nearby, mentionsLoading, isNearTimedSkeleton }) =>
      mentionsLoading &&
      !isNearTimedSkeleton() &&
      EMPTY_STATE_RE.test(text) &&
      LENGTH_ZERO_RE.test(nearby(-6, 6)) &&
      !GATE_RE.test(nearby(-6, 6)) &&
      !EARLY_RETURN_GATE_RE.test(nearby(-40, 0)),
  },
  'null-fallback-in-overlay': {
    hint: 'Suspense fallback={null} in a file with a popup/dropdown/overlay — the open surface is 0 px high until the chunk arrives; reuse the panel skeleton as the fallback',
    test: ({ text, hasOverlay }) =>
      hasOverlay && /fallback=\{null\}/.test(text),
  },
  'non-compliant-skeleton': {
    hint: 'Skeleton with the paragraph/showTitle/avatar shortcuts or a color prop — sizes and colours differ from the design; rebuild from explicit bars/circles, SkeletonTone and SKELETON_* under one SkeletonShimmer',
    test: ({ text, tagText }) =>
      /<Skeleton\b/.test(text) &&
      /\b(?:paragraph|showTitle|avatar|color)=/.test(tagText()),
  },
};

const discoverProjects = () => {
  const projects = [];
  const chatSrc = join(ROOT, 'apps/chat/src');
  if (existsSync(chatSrc)) projects.push({ name: 'chat', src: chatSrc });
  for (const name of readdirSync(join(ROOT, 'libs'))) {
    const src = join(ROOT, 'libs', name, 'src');
    if (!SKIPPED_PROJECTS.has(name) && existsSync(src)) {
      projects.push({ name, src });
    }
  }
  return projects;
};

/* A misspelt name would otherwise scan nothing and report a clean result. */
const listProjects = () => {
  const projects = discoverProjects();
  const known = new Set(projects.map(({ name }) => name));
  const unknown = [...projectFilter].filter((name) => !known.has(name));
  if (unknown.length > 0) {
    console.error(
      `Unknown project: ${unknown.join(', ')}. Known projects: ${[...known].join(', ')}.`,
    );
    process.exit(2);
  }
  return projects.filter(
    ({ name }) => projectFilter.size === 0 || projectFilter.has(name),
  );
};

const isSourceFile = (path) =>
  /\.tsx?$/.test(path) &&
  !/\.d\.ts$/.test(path) &&
  !/(^|[\\/])(tests|mocks|stories)[\\/]|\.(spec|test|stories)\.tsx?$/.test(
    path,
  );

const walk = function* (dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      yield* walk(path);
    } else if (isSourceFile(path)) {
      yield path;
    }
  }
};

const changedFiles = () => {
  if (base == null) return null;
  const output = execFileSync(
    'git',
    ['diff', '--name-only', `${base}...HEAD`],
    { cwd: ROOT, encoding: 'utf8' },
  );
  const untracked = execFileSync(
    'git',
    ['ls-files', '--others', '--exclude-standard'],
    { cwd: ROOT, encoding: 'utf8' },
  );
  const working = execFileSync('git', ['diff', '--name-only', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return new Set(
    `${output}\n${untracked}\n${working}`.split('\n').filter(Boolean),
  );
};

const isCommentLine = (text) => /^\s*(\/\/|\/\*|\*|\{\/\*)/.test(text);

const scanFile = (path) => {
  const source = readFileSync(path, 'utf8');
  const lines = source.split('\n');
  const context = {
    hasOverlay: OVERLAY_RE.test(source),
    mentionsLoading: /\bis\w*(?:Loading|Fetching|Pending)\w*\b/.test(source),
  };
  const hits = [];
  for (const [index, text] of lines.entries()) {
    if (isCommentLine(text)) continue;
    const nearby = (from, to) =>
      lines.slice(Math.max(0, index + from), index + to + 1).join('\n');
    /* A timed skeleton this close usually belongs to the same surface. */
    const isNearTimedSkeleton = () => TIMED_SKELETON_RE.test(nearby(-60, 60));
    /* The JSX tag starting on this line, up to its closing `>` (max 12 lines). */
    const tagText = () => {
      const end = lines
        .slice(index, index + 12)
        .findIndex((next) => /\/?>\s*$/.test(next));
      return nearby(0, end === -1 ? 11 : end);
    };
    for (const [id, signal] of Object.entries(SIGNALS)) {
      /* A multi-line JSX tag matches on consecutive lines; report it once. */
      const isContinuation = hits.some(
        (hit) => hit.id === id && hit.line === index,
      );
      if (
        !isContinuation &&
        signal.test({ ...context, text, nearby, tagText, isNearTimedSkeleton })
      ) {
        hits.push({ id, line: index + 1, text: text.trim().slice(0, 140) });
      }
    }
  }
  return hits;
};

const main = () => {
  const changed = changedFiles();
  const report = [];
  for (const project of listProjects()) {
    const entries = [];
    for (const path of walk(project.src)) {
      const rel = relative(ROOT, path).split(sep).join('/');
      if (changed && !changed.has(rel)) continue;
      for (const hit of scanFile(path)) entries.push({ path: rel, ...hit });
    }
    if (entries.length > 0) report.push({ project: project.name, entries });
  }

  if (isJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (report.length === 0) {
    console.log('No loading-skeleton candidates.');
    return;
  }
  console.log('| Project | Candidates |\n| --- | --- |');
  for (const { project, entries } of report) {
    console.log(`| ${project} | ${entries.length} |`);
  }
  console.log('');
  for (const { project, entries } of report) {
    console.log(`# ${project}`);
    for (const [id, { hint }] of Object.entries(SIGNALS)) {
      const group = entries.filter((entry) => entry.id === id);
      if (group.length === 0) continue;
      console.log(`## ${id} (${group.length}) — ${hint}`);
      /* One row per file: its line numbers, then the first hit's text. */
      const byPath = new Map();
      for (const entry of group) {
        byPath.set(entry.path, [...(byPath.get(entry.path) ?? []), entry]);
      }
      for (const [path, hits] of byPath) {
        const lineList = hits.map((hit) => hit.line).join(', ');
        console.log(`  ${path}:${lineList}  ${hits[0].text}`);
      }
    }
    console.log('');
  }
};

main();
