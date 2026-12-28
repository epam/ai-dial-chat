#!/usr/bin/env node
/*
 * Prints a short orientation block when a Claude Code session starts (the
 * SessionStart hook in .claude/settings.json adds stdout to the context): the
 * current branch, how many paths are uncommitted, and the open OpenSpec
 * changes with their task progress. The main checkout is shared between
 * sessions, so the branch is not always the one the last session left.
 *
 * Read-only, and it never fails: a git call that fails (no git, or output past
 * the buffer) leaves its line out rather than guessing, and a missing openspec
 * folder just shortens the output, so a session always starts. Paths resolve
 * from the repository root, so the hook works from any current directory.
 *
 * Usage: node "$CLAUDE_PROJECT_DIR/scripts/session-context.mjs"
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CHANGES_DIRECTORY = join(REPO_ROOT, 'openspec/changes');

/* A large untracked tree can pass Node's 1 MB default; past this the call fails and its line is left out. */
const GIT_MAX_BUFFER = 64 * 1024 * 1024;

/** The trimmed output of a git command, or null when it failed. */
const git = (...args) => {
  try {
    return execFileSync('git', args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: GIT_MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
};

const taskProgress = (change) => {
  const tasksFile = join(CHANGES_DIRECTORY, change, 'tasks.md');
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

const currentBranch = git('branch', '--show-current');
const status = git('status', '--porcelain');
const changes = openChanges();

const branchLine = () => {
  if (currentBranch === null) return [];
  const branch = currentBranch || '(detached HEAD)';
  if (status === null) return [`Branch: ${branch}`];
  const uncommitted = status.split('\n').filter(Boolean).length;
  return [
    `Branch: ${branch}` +
      (uncommitted ? ` (${uncommitted} uncommitted paths)` : ' (clean)'),
  ];
};

const lines = [
  ...branchLine(),
  changes.length ? 'Open OpenSpec changes:' : 'Open OpenSpec changes: none',
  ...changes.map((change) => `- ${change}${taskProgress(change)}`),
];

console.log(lines.join('\n'));
