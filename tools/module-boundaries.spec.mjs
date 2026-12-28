/*
 * Regression tests for the module-boundary rules in eslint.config.mjs: the
 * `type:*` depConstraints of `@nx/enforce-module-boundaries` and the
 * `no-restricted-imports` guards on the fixture and hooks/UI edges. Each case
 * lints an in-memory import as if it lived in the source project's src/
 * folder; no source file is written to disk.
 * Run: node --test tools/module-boundaries.spec.mjs
 */

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createProjectGraphAsync, readCachedProjectGraph } from '@nx/devkit';
import { ESLint } from 'eslint';

const RULE = '@nx/enforce-module-boundaries';
const RESTRICTED_RULE = 'no-restricted-imports';
const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));
const eslint = new ESLint({ cwd: workspaceRoot });

/*
 * `@nx/enforce-module-boundaries` reads only the cached project graph and
 * silently skips itself when there is none — as on a fresh CI checkout where
 * no `nx` command ran first — which would turn every "cannot import" case
 * into a 0-error failure and every "may import" case into a vacuous pass.
 * Build (and cache) the graph up front, and fail loudly if it is still missing.
 */
before(async () => {
  await createProjectGraphAsync({ exitOnError: false });
  assert.ok(
    readCachedProjectGraph(),
    'no cached Nx project graph, so the boundary rule would be skipped',
  );
});

const boundaryErrors = async (
  projectRoot,
  specifier,
  ruleId = RULE,
  importedNames,
) => {
  const names = importedNames?.join(', ');
  const source = names
    ? `import { ${names} } from '${specifier}';\n\nexport { ${names} };\n`
    : `import * as probe from '${specifier}';\n\nexport default probe;\n`;
  const [result] = await eslint.lintText(source, {
    filePath: `${workspaceRoot}${projectRoot}/src/__module-boundaries-probe__.ts`,
  });
  return result.messages.filter((message) => message.ruleId === ruleId);
};

/*
 * `nx lint` runs `eslint .` from the project folder, so a root config block
 * whose globs are written from the repo root only applies there if it sets
 * `basePath`. Lint the probe the same way to prove that it does.
 */
const projectCwdErrors = async (projectRoot, specifier, importedNames) => {
  const projectEslint = new ESLint({ cwd: join(workspaceRoot, projectRoot) });
  const names = importedNames.join(', ');
  const [result] = await projectEslint.lintText(
    `import { ${names} } from '${specifier}';\n\nexport { ${names} };\n`,
    {
      filePath: join(
        workspaceRoot,
        projectRoot,
        'src',
        '__module-boundaries-probe__.ts',
      ),
    },
  );
  return result.messages.filter(
    (message) => message.ruleId === RESTRICTED_RULE,
  );
};

for (const [title, { project, importPath, message }] of [
  [
    'a UI lib cannot import the generated API client',
    {
      project: 'libs/catalog',
      importPath: '@epam/ai-dial-chat-api-client',
      message: /type:ui/,
    },
  ],
  /*
   * Every feature lib already depends on chat-shared, so Nx reports the cycle
   * before it checks tags.
   */
  [
    'chat-shared cannot import a feature lib',
    {
      project: 'libs/chat-shared',
      importPath: '@epam/ai-dial-catalog',
      message: /Circular dependency/,
    },
  ],
  [
    'chat-shared cannot import a non-shared lib',
    {
      project: 'libs/chat-shared',
      importPath: '@epam/ai-dial-chat-api-client',
      message: /type:shared/,
    },
  ],
  [
    'the backend cannot import a frontend lib',
    {
      project: 'apps/chat-api',
      importPath: '@epam/ai-dial-chat-shared',
      message: /type:backend/,
    },
  ],
  [
    'a sandbox app cannot import the generated API client',
    {
      project: 'apps/chat-overlay-sandbox',
      importPath: '@epam/ai-dial-chat-api-client',
      message: /type:fixture/,
    },
  ],
]) {
  test(title, async () => {
    const errors = await boundaryErrors(project, importPath);
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, message);
  });
}

test('a consumer fixture cannot import the generated API client', async () => {
  const errors = await boundaryErrors(
    'tools/scheduled-tasks-consumer-fixture',
    '@epam/ai-dial-chat-api-client',
    RESTRICTED_RULE,
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /Consumer fixtures are external hosts/);
});

test('chat-hooks may import the generated API client', async () => {
  const errors = await boundaryErrors(
    'libs/chat-hooks',
    '@epam/ai-dial-chat-api-client',
  );
  assert.deepEqual(errors, []);
});

test('chat-hooks cannot import a hook from a feature lib', async () => {
  const errors = await boundaryErrors(
    'libs/chat-hooks',
    '@epam/ai-dial-catalog',
    RESTRICTED_RULE,
    ['useFavColumns'],
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /not its hooks/);
});

test("chat-hooks may import a feature lib's types, enums and pure functions", async () => {
  const errors = await boundaryErrors(
    'libs/chat-hooks',
    '@epam/ai-dial-catalog',
    RESTRICTED_RULE,
    ['CatalogLimitStatus', 'getCatalogItemTabs'],
  );
  assert.deepEqual(errors, []);
});

test('chat-hooks may import the settings-panel row action enum', async () => {
  const errors = await boundaryErrors(
    'libs/chat-hooks',
    '@epam/ai-dial-settings-panel',
    RESTRICTED_RULE,
    ['ExtensionServiceActionKind'],
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(
    await boundaryErrors('libs/chat-hooks', '@epam/ai-dial-settings-panel'),
    [],
  );
});

test('a feature lib other than toolset-editor cannot import chat-hooks', async () => {
  const errors = await boundaryErrors(
    'libs/catalog',
    '@epam/ai-dial-chat-hooks',
    RESTRICTED_RULE,
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /Only toolset-editor/);
});

test('toolset-editor may import a chat-hooks scoped entry', async () => {
  const errors = await boundaryErrors(
    'libs/toolset-editor',
    '@epam/ai-dial-chat-hooks/utils',
    RESTRICTED_RULE,
    ['getApiErrorDetails'],
  );
  assert.deepEqual(errors, []);
});

for (const project of ['apps/chat', 'libs/toolset-editor']) {
  test(`${project} cannot import the chat-hooks root barrel`, async () => {
    const errors = await boundaryErrors(
      project,
      '@epam/ai-dial-chat-hooks',
      RESTRICTED_RULE,
      ['getApiErrorDetails'],
    );
    assert.equal(errors.length, 1);
    assert.match(errors[0].message, /scoped entry/);
  });

  test(`${project} still reports a relative import with an extension`, async () => {
    const errors = await boundaryErrors(
      project,
      './probe.ts',
      RESTRICTED_RULE,
      ['probe'],
    );
    assert.equal(errors.length, 1);
    assert.match(
      errors[0].message,
      /Omit JavaScript and TypeScript extensions/,
    );
  });

  test(`the chat-hooks root guard applies when lint runs from ${project}`, async () => {
    const errors = await projectCwdErrors(project, '@epam/ai-dial-chat-hooks', [
      'getApiErrorDetails',
    ]);
    assert.equal(errors.length, 1);
  });
}

/*
 * `no-restricted-imports` sees only declarations; a `no-restricted-syntax`
 * block covers the call and type forms. The spec probe proves it also reaches
 * spec files, where a stale root `vi.mock` would otherwise stop applying.
 */
const ROOT_SYNTAX_RULE = 'no-restricted-syntax';
const rootSyntaxErrors = async (projectRoot, fileName, source) => {
  const [result] = await eslint.lintText(source, {
    filePath: join(workspaceRoot, projectRoot, 'src', fileName),
  });
  return result.messages.filter(
    (message) => message.ruleId === ROOT_SYNTAX_RULE,
  );
};

for (const project of ['apps/chat', 'libs/toolset-editor']) {
  for (const [form, fileName, source] of [
    [
      'vi.mock',
      '__probe__.spec.tsx',
      "import { vi } from 'vitest';\n\nvi.mock('@epam/ai-dial-chat-hooks', () => ({}));\n",
    ],
    [
      'import()',
      '__probe__.ts',
      "export const probe = () => import('@epam/ai-dial-chat-hooks');\n",
    ],
    [
      'typeof import()',
      '__probe__.ts',
      "export type Probe = typeof import('@epam/ai-dial-chat-hooks');\n",
    ],
  ]) {
    test(`${project} cannot reach the chat-hooks root through ${form}`, async () => {
      const errors = await rootSyntaxErrors(project, fileName, source);
      assert.equal(errors.length, 1);
      assert.match(errors[0].message, /scoped entry/);
    });
  }

  test(`${project} may vi.mock a chat-hooks scoped entry`, async () => {
    const errors = await rootSyntaxErrors(
      project,
      '__probe__.spec.tsx',
      "import { vi } from 'vitest';\n\nvi.mock('@epam/ai-dial-chat-hooks/utils', () => ({}));\n",
    );
    assert.deepEqual(errors, []);
  });
}

test('a raw role="status" element is still reported in apps/chat', async () => {
  const errors = await rootSyntaxErrors(
    'apps/chat',
    '__probe__.tsx',
    'export const Probe = () => <div role="status" />;\n',
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /LiveRegion/);
});

test('toolset-editor cannot import a chat-hooks entry other than /oauth and /utils', async () => {
  const errors = await boundaryErrors(
    'libs/toolset-editor',
    '@epam/ai-dial-chat-hooks/viewport-layout',
    RESTRICTED_RULE,
    ['usePanelMaxWidth'],
  );
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /\/oauth and \/utils/);
});

test('apps/chat may import a chat-hooks scoped entry', async () => {
  const errors = await boundaryErrors(
    'apps/chat',
    '@epam/ai-dial-chat-hooks/utils',
    RESTRICTED_RULE,
    ['getApiErrorDetails'],
  );
  assert.deepEqual(errors, []);
});

test('chat-hooks may call a hook from a package it depends on for data shapes', async () => {
  const errors = await boundaryErrors(
    'libs/chat-hooks',
    '@epam/ai-dial-attachment-canvas',
    RESTRICTED_RULE,
    ['useAttachmentCanvas'],
  );
  assert.deepEqual(errors, []);
});

test('the chat-hooks hooks guard applies when lint runs from libs/chat-hooks', async () => {
  const errors = await projectCwdErrors(
    'libs/chat-hooks',
    '@epam/ai-dial-catalog',
    ['useFavColumns'],
  );
  assert.equal(errors.length, 1);
});

test('the chat-hooks importer guard applies when lint runs from a feature lib', async () => {
  const errors = await projectCwdErrors(
    'libs/catalog',
    '@epam/ai-dial-chat-hooks',
    ['getApiErrorDetails'],
  );
  assert.equal(errors.length, 1);
});

/*
 * `tools/testing/*.mjs` holds test-only helpers (`skeleton.mjs`). The Nx rule
 * allows importing them, and an `import/no-restricted-paths` block keeps them
 * out of the source that ships. Lint the probe from the given cwd, so the
 * project-folder case proves that block sets `basePath`.
 */
const TESTING_HELPERS_RULES = new Set([RULE, 'import/no-restricted-paths']);
const testingHelperErrors = async (cwd, relativeFilePath) => {
  const filePath = join(workspaceRoot, relativeFilePath);
  const specifier = relative(
    dirname(filePath),
    join(workspaceRoot, 'tools/testing/skeleton.mjs'),
  ).replaceAll('\\', '/');
  const probeEslint = new ESLint({ cwd: join(workspaceRoot, cwd) });
  const [result] = await probeEslint.lintText(
    `import { advancePastSkeletonDelay } from '${specifier}';\n\nexport { advancePastSkeletonDelay };\n`,
    { filePath },
  );
  return result.messages.filter((message) =>
    TESTING_HELPERS_RULES.has(message.ruleId),
  );
};

test('lib source cannot import the test-only helpers in tools/testing', async () => {
  const errors = await testingHelperErrors(
    '.',
    'libs/catalog/src/__module-boundaries-probe__.ts',
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0].ruleId, 'import/no-restricted-paths');
});

test('the tools/testing guard applies when lint runs from the project folder', async () => {
  const errors = await testingHelperErrors(
    'apps/chat',
    'apps/chat/src/__module-boundaries-probe__.ts',
  );
  assert.equal(errors.length, 1);
  assert.equal(errors[0].ruleId, 'import/no-restricted-paths');
});

test('a spec may import the test-only helpers in tools/testing', async () => {
  const errors = await testingHelperErrors(
    'libs/catalog',
    'libs/catalog/src/tests/__module-boundaries-probe__.spec.ts',
  );
  assert.deepEqual(errors, []);
});

/*
 * Outside its hooks and context providers, which own the calls, apps/chat
 * imports only types and the two URL builders from server-api. Lint from the project folder, as `nx lint` does.
 */
const SERVER_API_RULE = '@typescript-eslint/no-restricted-imports';

const serverApiErrors = async (filePath, source) => {
  const projectEslint = new ESLint({ cwd: join(workspaceRoot, 'apps/chat') });
  const [result] = await projectEslint.lintText(source, {
    filePath: join(workspaceRoot, filePath),
  });
  return result.messages.filter(
    (message) => message.ruleId === SERVER_API_RULE,
  );
};

test('an apps/chat page cannot import a server-api function', async () => {
  const errors = await serverApiErrors(
    'apps/chat/src/pages/Probe/__module-boundaries-probe__.tsx',
    "import { getToolset } from '../../server-api/toolsets';\n\nexport { getToolset };\n",
  );
  assert.equal(errors.length, 1);
});

test('an apps/chat component may import a server-api type', async () => {
  const errors = await serverApiErrors(
    'apps/chat/src/components/Probe/__module-boundaries-probe__.tsx',
    "import type { ClientChannelReportResult } from '../../server-api/client-channel';\n\nexport type Probe = ClientChannelReportResult;\n",
  );
  assert.deepEqual(errors, []);
});

test('an apps/chat util cannot import a server-api function', async () => {
  const errors = await serverApiErrors(
    'apps/chat/src/utils/__module-boundaries-probe__.ts',
    "import { getToolset } from '../server-api/toolsets';\n\nexport { getToolset };\n",
  );
  assert.equal(errors.length, 1);
});

test('the apps/chat app shell cannot import a server-api function', async () => {
  const errors = await serverApiErrors(
    'apps/chat/src/app/__module-boundaries-probe__.tsx',
    "import { checkHealth } from '../server-api/health.api';\n\nexport { checkHealth };\n",
  );
  assert.equal(errors.length, 1);
});

test('an apps/chat util may import only the URL builders of server-api', async () => {
  const allowed = await serverApiErrors(
    'apps/chat/src/utils/__module-boundaries-probe__.ts',
    "import { ApiEndpoints } from '../server-api/base';\nimport { getThemeAssetUrl } from '../server-api/themes.api';\n\nexport { ApiEndpoints, getThemeAssetUrl };\n",
  );
  assert.deepEqual(allowed, []);

  const rejected = await serverApiErrors(
    'apps/chat/src/utils/__module-boundaries-probe__.ts',
    "import { getCsrfToken } from '../server-api/base';\nimport { getThemeCatalog } from '../server-api/themes.api';\n\nexport { getCsrfToken, getThemeCatalog };\n",
  );
  assert.equal(rejected.length, 2);
});

test('an apps/chat hook may import a server-api function', async () => {
  const errors = await serverApiErrors(
    'apps/chat/src/hooks/probe/__module-boundaries-probe__.ts',
    "import { getToolset } from '../../server-api/toolsets';\n\nexport { getToolset };\n",
  );
  assert.deepEqual(errors, []);
});

test('chat-hooks has no .tsx file outside its tests', () => {
  const collectTsx = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === 'tests' ? [] : collectTsx(path);
      }
      return entry.name.endsWith('.tsx') && !entry.name.includes('.spec.')
        ? [path]
        : [];
    });
  assert.deepEqual(collectTsx(join(workspaceRoot, 'libs/chat-hooks/src')), []);
});

/*
 * HTTP calls in `apps/chat` go through `server-api`: a hook or component
 * that calls `fetch` (bare or through `window`, `globalThis` or `self`) is reported, a server-api
 * module is not. Linted from the project folder, as `nx lint` does.
 */
const FETCH_RULES = new Set([
  'no-restricted-globals',
  'no-restricted-properties',
]);
const appFetchErrors = async (relativeFilePath, call) => {
  const probeEslint = new ESLint({ cwd: join(workspaceRoot, 'apps/chat') });
  const [result] = await probeEslint.lintText(
    `export const probe = () => ${call}('/probe');\n`,
    { filePath: join(workspaceRoot, relativeFilePath) },
  );
  return result.messages.filter((message) => FETCH_RULES.has(message.ruleId));
};

test('an app hook cannot call fetch directly', async () => {
  for (const call of [
    'fetch',
    'window.fetch',
    'globalThis.fetch',
    'self.fetch',
  ]) {
    const errors = await appFetchErrors(
      'apps/chat/src/hooks/__module-boundaries-probe__.ts',
      call,
    );
    assert.equal(errors.length, 1, call);
    assert.match(errors[0].message, /server-api/);
  }
});

test('a server-api module may call fetch', async () => {
  const errors = await appFetchErrors(
    'apps/chat/src/server-api/__module-boundaries-probe__.ts',
    'fetch',
  );
  assert.deepEqual(errors, []);
});
