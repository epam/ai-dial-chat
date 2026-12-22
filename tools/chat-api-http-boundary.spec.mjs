/*
 * Regression tests for the chat-api HTTP-adapter boundary in
 * apps/chat-api/eslint.config.mjs: Express, multer, cookie-parser, compression
 * and @nestjs/platform-express (and `src/http/express/**`) are importable only
 * at the edge. Inline `import()` types, dynamic imports and `require` of
 * those packages are refused too, and only `src/http/index.ts` imports `./express/`.
 * Each case lints an in-memory file; nothing is written to disk.
 * Run: node --test tools/chat-api-http-boundary.spec.mjs
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';

const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));
const eslint = new ESLint({ cwd: `${workspaceRoot}apps/chat-api` });
const SRC = 'apps/chat-api/src';

const messages = async (file, code) => {
  const [result] = await eslint.lintText(code, {
    filePath: `${workspaceRoot}${SRC}/${file}`,
  });
  return result.messages.filter(
    (m) =>
      m.ruleId === '@typescript-eslint/no-restricted-imports' ||
      m.ruleId === 'no-restricted-syntax' ||
      m.ruleId === 'no-restricted-globals',
  );
};

const DOMAIN = 'files/example.controller.ts';
const BANNED_IMPORTS = [
  "import type { Request } from 'express';",
  "import type { Request } from 'express-serve-static-core';",
  "import multer from 'multer';",
  "import cookieParser from 'cookie-parser';",
  "import compression from 'compression';",
  "import { FileInterceptor } from '@nestjs/platform-express';",
  "import { toHttpResponse } from '../http/express/express-bridge';",
  "import { x } from '../http/express/express-response';",
  "import { UploadedFile } from '@nestjs/common';",
  "import { UploadedFiles as Parts } from '@nestjs/common';",
];
const BANNED_SYNTAX = [
  'export const a: Express.Multer.File | undefined = undefined;',
  'export type L = Express.Locals;',
  'export interface R extends Express.Request { traceId: string }',
  'export class Session implements Express.Locals {}',
  "export type R = import('express').Request;",
  "export type U = import('@nestjs/platform-express').MulterModuleOptions;",
  "export const load = () => import('multer');",
  "export const load = () => import('../http/express/express-bridge');",
  'export const load = () => import(`../http/express/express-bridge`);',
  "export type R = ReturnType<typeof import('../http/express/express-bridge').toExpress>;",
  "export const load = () => import('../../http/express');",
  "export const load = () => import('./express/express-bridge');",
  "export type R = typeof import('./express/express-bridge');",
  "export const e = require('express');",
];

for (const code of [...BANNED_IMPORTS, ...BANNED_SYNTAX]) {
  test(`domain code cannot: ${code}`, async () => {
    const found = await messages(DOMAIN, code);
    assert.ok(found.length > 0, `expected a violation for: ${code}`);
  });
}

for (const [file, code] of [
  ['http/express/example.ts', BANNED_IMPORTS[0]],
  ['http/express/example.ts', BANNED_SYNTAX[0]],
  ['bootstrap.ts', BANNED_IMPORTS[3]],
  ['files/tests/example.spec.ts', BANNED_IMPORTS[0]],
  ['files/example.spec.ts', BANNED_IMPORTS[7]],
  [DOMAIN, "import { HttpRequest } from '../http';"],
  [DOMAIN, "import { UploadedDiskFile, UploadedMemoryFiles } from '../http';"],
  [DOMAIN, "import { Controller } from '@nestjs/common';"],
  [
    'http/index.ts',
    "export { createSseSink } from './express/express-sse-sink';",
  ],
  [DOMAIN, "export type R = import('./local-types').Request;"],
  [DOMAIN, "export const load = () => import('../http');"],
  [DOMAIN, "export const load = () => import('../http/expressions');"],
  [DOMAIN, 'export interface R extends Other.Request { traceId: string }'],
]) {
  test(`allowed in ${file}: ${code}`, async () => {
    assert.deepEqual(await messages(file, code), []);
  });
}

test('logger and `as string` guards still apply in domain code', async () => {
  const log = await messages(
    DOMAIN,
    'export const f = (logger: any, err: any) => logger.error(err.message);',
  );
  assert.ok(log.length > 0);
  const cast = await messages(
    DOMAIN,
    'export const s = 1 as unknown as string;',
  );
  assert.ok(cast.length > 0);
});

test('seam modules other than http/index.ts cannot import ./express/', async () => {
  const found = await messages(
    'http/http-response.ts',
    "import { toExpress } from './express/express-bridge';",
  );
  assert.ok(found.length > 0);
});

test('http/index.ts still cannot import express itself', async () => {
  const found = await messages('http/index.ts', "import 'express';");
  assert.ok(found.length > 0);
});
