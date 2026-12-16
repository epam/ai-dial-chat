#!/usr/bin/env node
// Prints a short orientation block when a Claude Code session starts (the
// SessionStart hook in .claude/settings.json adds stdout to the context): the
// current branch, how many paths are uncommitted, and the open OpenSpec
// changes with their task progress. The main checkout is shared between
// sessions, so the branch is not always the one the last session left.
//
// Read-only, and it never fails: a missing git or openspec folder just shortens
// the output, so a session always starts.
//
// Usage: node scripts/session-context.mjs

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const CHANGES_DIRECTORY = 'openspec/changes';

const git = (...args) => {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
};

const taskProgress = (change) => {
  const tasksFile = `${CHANGES_DIRECTORY}/${change}/tasks.md`;
  if (!existsSync(tasksFile)) return '';

  const tasks = readFileSync(tasksFile, 'utf8');
  const all = tasks.match(/^\s*- \[[ x]\]/gim) ?? [];
  const done = tasks.match(/^\s*- \[x\]/gim) ?? [];
  return ` — ${done.length}/${all.length} tasks`;
};

const openChanges = () =>
  existsSync(CHANGES_DIRECTORY)
    ? readdirSync(CHANGES_DIRECTORY, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name !== 'archive')
        .map((entry) => entry.name)
    : [];

const branch = git('branch', '--show-current') || '(detached HEAD)';
const uncommitted = git('status', '--porcelain')
  .split('\n')
  .filter(Boolean).length;
const changes = openChanges();

const lines = [
  `Branch: ${branch}` +
    (uncommitted ? ` (${uncommitted} uncommitted paths)` : ' (clean)'),
  changes.length ? 'Open OpenSpec changes:' : 'Open OpenSpec changes: none',
  ...changes.map((change) => `- ${change}${taskProgress(change)}`),
];

console.log(lines.join('\n'));
