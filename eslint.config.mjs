import nx from '@nx/eslint-plugin';
import stylistic from '@stylistic/eslint-plugin';
import vitest from '@vitest/eslint-plugin';
import prettierConfig from 'eslint-config-prettier';
import importPlugin from 'eslint-plugin-import';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import tailwindcss from 'eslint-plugin-tailwindcss';
import testingLibrary from 'eslint-plugin-testing-library';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Every `type:ui` lib's package name, read from the Nx tags so new feature libs are covered.
/*
 * Absolute workspace root. Blocks whose globs are written from the repo root
 * set it as `basePath`, so they match whether ESLint runs from the root or
 * from a project folder (`nx lint` runs `eslint .` there, where a bare
 * `libs/*` glob would match nothing).
 */
const workspaceRoot = fileURLToPath(new URL('.', import.meta.url));

const uiLibPackageNames = readdirSync(new URL('./libs', import.meta.url))
  .map((dir) => new URL(`./libs/${dir}/package.json`, import.meta.url))
  .filter((manifestUrl) => existsSync(manifestUrl))
  .map((manifestUrl) => JSON.parse(readFileSync(manifestUrl, 'utf8')))
  .filter((manifest) => manifest.nx?.tags?.includes('type:ui'))
  .map((manifest) => manifest.name);

/*
 * Host-agnostic packages that describe DIAL Core's data shapes and that
 * AGENTS.md lets chat-hooks depend on ("Library isolation"). Their hooks — the
 * attachment canvas context, annotation grouping — are part of that data
 * layer, so the chat-hooks hooks guard below does not cover them.
 */
const chatHooksDataPackageNames = [
  '@epam/ai-dial-chat-shared',
  '@epam/ai-dial-share',
  '@epam/ai-dial-quotations',
  '@epam/ai-dial-source-panel',
  '@epam/ai-dial-attachment-canvas',
];

const relativeImportExtensionPattern = {
  regex: '^\\.{1,2}/.+\\.(?:js|jsx|ts|tsx)$',
  message:
    'Omit JavaScript and TypeScript extensions from relative source imports.',
};

const rawLiveRegionRoleRestriction = {
  selector:
    "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='role'] Literal[value=/^(status|alert)$/]",
  message:
    'Use the kit LiveRegion (always mounted, condition on its children) instead of a raw role="status"/"alert" element. See .claude/rules/a11y.md.',
};

const CHAT_HOOKS_ROOT_MESSAGE =
  'Use a chat-hooks scoped entry (@epam/ai-dial-chat-hooks/<entry>), not the root barrel.';
const chatHooksRootSyntaxRestrictions = [
  "CallExpression[callee.object.name='vi'] > Literal[value='@epam/ai-dial-chat-hooks']",
  "ImportExpression > Literal[value='@epam/ai-dial-chat-hooks']",
  "TSImportType Literal[value='@epam/ai-dial-chat-hooks']",
].map((selector) => ({ selector, message: CHAT_HOOKS_ROOT_MESSAGE }));

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: [
      '**/dist',
      '**/out-tsc',
      '**/vite.config.*.timestamp*',
      '**/vitest.config.*.timestamp*',
      '**/node_modules',
      '**/.nx',
    ],
  },
  {
    // `@nx/enforce-module-boundaries` is intended to police imports between Nx
    // project source code. Bundler/tooling configs that sit at a project root
    // (vite.config.ts, etc.) are workspace-level concerns that legitimately
    // reach across the source graph (e.g. a lib build importing the shared
    // Tailwind theme so its isolated build emits matching CSS). Scope
    // the rule to `**/src/**` so it governs source code only — instead of
    // adding per-path `allow` exceptions every time a build config needs to
    // reach a sibling. The rest of the lint rules below keep their broader
    // scope.
    //
    // Every project carries exactly one `type:*` tag (see docs/architecture.md
    // "Module boundary rules"). A kind that may import nothing lists only its
    // own tag, because Nx treats an empty `onlyDependOnLibsWithTags` as "any".
    // `type:hooks` -> `type:ui` and `type:ui` -> `type:hooks` are known debt.
    files: ['**/src/**/*.{ts,tsx,js,jsx,cts,mts,cjs,mjs}'],
    rules: {
      'no-console': ['error', { allow: ['warn', 'error', 'info'] }],
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          /*
           * `tools/testing/*.mjs` holds unpublished, test-only helpers that
           * specs across apps and libs share (`skeleton.mjs`).
           */
          allow: [
            '^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$',
            '^.*/tools/testing/[^/]+\\.mjs$',
          ],
          depConstraints: [
            {
              sourceTag: 'type:app',
              onlyDependOnLibsWithTags: [
                'type:shared',
                'type:ui',
                'type:hooks',
                'type:api-client',
              ],
            },
            {
              sourceTag: 'type:hooks',
              onlyDependOnLibsWithTags: [
                'type:shared',
                'type:ui',
                'type:api-client',
              ],
            },
            {
              sourceTag: 'type:ui',
              onlyDependOnLibsWithTags: [
                'type:shared',
                'type:ui',
                'type:hooks',
              ],
            },
            {
              sourceTag: 'type:shared',
              onlyDependOnLibsWithTags: ['type:shared'],
            },
            {
              sourceTag: 'type:api-client',
              onlyDependOnLibsWithTags: ['type:api-client'],
            },
            {
              sourceTag: 'type:backend',
              onlyDependOnLibsWithTags: ['type:backend'],
            },
            {
              sourceTag: 'type:fixture',
              onlyDependOnLibsWithTags: [
                'type:shared',
                'type:ui',
                'type:hooks',
              ],
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    plugins: {
      '@stylistic': stylistic,
      import: importPlugin,
      'jsx-a11y': jsxA11y,
      'react-hooks': reactHooks,
      tailwindcss,
    },
    settings: {
      tailwindcss: {
        /*
         * Absolute: a relative path is resolved against the nearest
         * package.json of each linted file, and every app and lib has its own.
         */
        cssConfigPath: fileURLToPath(
          new URL('./tools/tailwind/index.css', import.meta.url),
        ),
        /*
         * Replaces the plugin's default list, so the defaults are repeated;
         * `mergeClasses` (ui-kit) is how most class strings here are built.
         */
        functions: [
          'mergeClasses',
          'classnames',
          'classNames',
          'clsx',
          'cn',
          'ctl',
          'cva',
          'tv',
          'tw',
          'twMerge',
          'twJoin',
        ],
      },
    },
    rules: {
      /*
       * Formatting is Prettier's job alone: `npm run format:check` checks it
       * in CI and `npm run lint` writes it. Running Prettier as an ESLint rule
       * took ~40% of lint time and checked the same files twice.
       * `eslint-config-prettier` (last in this array) turns off the ESLint
       * rules that would fight it.
       */

      // Layout rules Prettier leaves alone
      'one-var': ['error', 'never'],
      // A multi-line comment is a starred block comment (all-ts.md)
      '@stylistic/multiline-comment-style': ['error', 'starred-block'],
      '@stylistic/padding-line-between-statements': [
        'error',
        { blankLine: 'always', prev: 'import', next: '*' },
        { blankLine: 'any', prev: 'import', next: 'import' },
        { blankLine: 'always', prev: '*', next: ['interface', 'type'] },
        { blankLine: 'always', prev: ['interface', 'type'], next: '*' },
        { blankLine: 'always', prev: '*', next: 'export' },
        { blankLine: 'any', prev: 'export', next: 'export' },
      ],

      // React Hooks rules
      'react-hooks/rules-of-hooks': 'off',
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/set-state-in-effect': 'off',
      'tailwindcss/no-contradicting-classname': 'error',
      'tailwindcss/enforces-canonical-classname': 'error',

      // Import rules
      'import/order': [
        'error',
        {
          groups: [
            'builtin',
            'external',
            'internal',
            'parent',
            'sibling',
            'index',
          ],
          'newlines-between': 'never',
          alphabetize: {
            order: 'asc',
            caseInsensitive: true,
          },
        },
      ],
      'import/no-duplicates': 'error',
      'import/no-unresolved': 'off', // TypeScript handles this
      'no-restricted-imports': [
        'error',
        { patterns: [relativeImportExtensionPattern] },
      ],

      // Accessibility rules
      'jsx-a11y/alt-text': 'warn',
      'jsx-a11y/anchor-has-content': 'warn',
      'jsx-a11y/anchor-is-valid': 'warn',
      'jsx-a11y/aria-props': 'warn',
      'jsx-a11y/aria-role': 'warn',
      'jsx-a11y/aria-unsupported-elements': 'warn',
      'jsx-a11y/click-events-have-key-events': 'warn',
      'jsx-a11y/heading-has-content': 'warn',
      'jsx-a11y/html-has-lang': 'warn',
      'jsx-a11y/iframe-has-title': 'warn',
      'jsx-a11y/img-redundant-alt': 'warn',
      'jsx-a11y/interactive-supports-focus': 'warn',
      'jsx-a11y/label-has-associated-control': 'warn',
      'jsx-a11y/no-noninteractive-element-interactions': 'warn',
      'jsx-a11y/no-static-element-interactions': 'warn',
      'jsx-a11y/role-has-required-aria-props': 'warn',
      'jsx-a11y/role-supports-aria-props': 'warn',
      'jsx-a11y/scope': 'warn',
    },
  },
  {
    /*
     * In-repo consumers import `chat-hooks` through its scoped entries
     * (`@epam/ai-dial-chat-hooks/<entry>`), so a module pulls in only the
     * peers its entry needs. External hosts keep the root barrel. `paths`
     * matches only the bare specifier; the relative-extension pattern is
     * repeated because a later block replaces the rule's options.
     */
    basePath: workspaceRoot,
    files: [
      'apps/chat/src/**/*.{ts,tsx}',
      'libs/toolset-editor/src/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [relativeImportExtensionPattern],
          paths: [
            {
              name: '@epam/ai-dial-chat-hooks',
              message:
                'Import chat-hooks through its scoped entry (@epam/ai-dial-chat-hooks/<entry>), not the root barrel.',
            },
          ],
        },
      ],
    },
  },
  {
    /*
     * `toolset-editor` takes only the `/oauth` and `/utils` entries (AGENTS.md
     * "Library isolation"). Replaces the block above for this lib, so it
     * repeats the root and relative-extension entries.
     */
    basePath: workspaceRoot,
    files: ['libs/toolset-editor/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            relativeImportExtensionPattern,
            {
              group: [
                '@epam/ai-dial-chat-hooks/*',
                '!@epam/ai-dial-chat-hooks/oauth',
                '!@epam/ai-dial-chat-hooks/utils',
              ],
              message:
                'toolset-editor imports only the chat-hooks /oauth and /utils entries.',
            },
          ],
          paths: [
            {
              name: '@epam/ai-dial-chat-hooks',
              message:
                'Import chat-hooks through its scoped entry (@epam/ai-dial-chat-hooks/<entry>), not the root barrel.',
            },
          ],
        },
      ],
    },
  },
  {
    /*
     * `.claude/rules/all-ts.md`: never a ternary inside a ternary. The glob is
     * project-relative (`**\/src/**`) so it also applies under each project's
     * own `eslint .`; `libs/celebrations` turns it off in its own config,
     * since refactors leave that code alone.
     */
    files: ['**/src/**/*.{ts,tsx}'],
    ignores: [
      '**/*.spec.ts',
      '**/*.spec.tsx',
      '**/tests/**',
      '**/stories/**',
      '**/*.stories.tsx',
      'libs/celebrations/**',
    ],
    rules: {
      'no-nested-ternary': 'error',
    },
  },
  {
    /*
     * A hand-rolled `role="status"`/`role="alert"` is usually rendered in the
     * same commit as its text, which screen readers announce late or not at
     * all (`.claude/rules/a11y.md` "Status feedback for dynamic content"). The
     * kit `LiveRegion` is always mounted; kit components that take a `role`
     * prop (`Notification`, `ErrorText`) are capitalised and not matched.
     */
    basePath: workspaceRoot,
    files: ['apps/*/src/**/*.tsx', 'libs/*/src/**/*.tsx'],
    ignores: [
      '**/*.spec.tsx',
      '**/tests/**',
      '**/stories/**',
      '**/*.stories.tsx',
    ],
    rules: {
      'no-restricted-syntax': ['error', rawLiveRegionRoleRestriction],
    },
  },
  {
    /*
     * `no-restricted-imports` sees only import/export declarations, so the
     * chat-hooks root guard is repeated here for `vi.mock`-style calls,
     * `import()` and `typeof import()`. This block comes after the
     * `role="status"` block and repeats its selector, because a later block
     * replaces the rule's options for the files both match.
     */
    basePath: workspaceRoot,
    files: [
      'apps/chat/src/**/*.{ts,tsx}',
      'libs/toolset-editor/src/**/*.{ts,tsx}',
    ],
    ignores: [
      '**/*.spec.tsx',
      '**/tests/**',
      '**/stories/**',
      '**/*.stories.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        rawLiveRegionRoleRestriction,
        ...chatHooksRootSyntaxRestrictions,
      ],
    },
  },
  {
    basePath: workspaceRoot,
    files: [
      'apps/chat/src/**/*.spec.tsx',
      'apps/chat/src/**/tests/**/*.{ts,tsx}',
      'apps/chat/src/**/stories/**/*.{ts,tsx}',
      'apps/chat/src/**/*.stories.tsx',
      'libs/toolset-editor/src/**/*.spec.tsx',
      'libs/toolset-editor/src/**/tests/**/*.{ts,tsx}',
      'libs/toolset-editor/src/**/stories/**/*.{ts,tsx}',
      'libs/toolset-editor/src/**/*.stories.tsx',
    ],
    rules: {
      'no-restricted-syntax': ['error', ...chatHooksRootSyntaxRestrictions],
    },
  },
  {
    /*
     * `tools/testing/*.mjs` imports Vitest and Testing Library, and the
     * module-boundaries allow-list admits it, so keep it out of the source
     * that ships. A rule of its own: the project blocks below replace the
     * `no-restricted-imports` options, which would drop a pattern added there.
     */
    basePath: workspaceRoot,
    files: ['apps/*/src/**/*.{ts,tsx}', 'libs/*/src/**/*.{ts,tsx}'],
    ignores: [
      '**/*.spec.ts',
      '**/*.spec.tsx',
      '**/tests/**',
      '**/stories/**',
      '**/*.stories.tsx',
      '**/test-setup.ts',
    ],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: [
                fileURLToPath(new URL('./apps', import.meta.url)),
                fileURLToPath(new URL('./libs', import.meta.url)),
              ],
              from: fileURLToPath(new URL('./tools/testing', import.meta.url)),
              message:
                'tools/testing holds test-only helpers; import them from specs only.',
            },
          ],
        },
      ],
    },
  },
  {
    /*
     * HTTP calls in the chat app go through `apps/chat/src/server-api`, which
     * owns request options, credentials and error mapping; app hooks and
     * context providers call a server-api function instead of `fetch`, and
     * components and pages reach it through a hook.
     */
    basePath: workspaceRoot,
    files: ['apps/chat/src/**/*.{ts,tsx}'],
    ignores: ['apps/chat/src/server-api/**', '**/*.spec.*', '**/tests/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'Call a server-api function from an app hook or context provider; do not fetch directly.',
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'window',
          property: 'fetch',
          message:
            'Call a server-api function from an app hook or context provider; do not fetch directly.',
        },
        {
          object: 'globalThis',
          property: 'fetch',
          message:
            'Call a server-api function from an app hook or context provider; do not fetch directly.',
        },
        {
          object: 'self',
          property: 'fetch',
          message:
            'Call a server-api function from an app hook or context provider; do not fetch directly.',
        },
      ],
    },
  },
  {
    /*
     * apps/chat reaches the backend only from app hooks (`hooks/`) and context
     * providers (`context/`): every other module (components, pages, utils,
     * the app shell) may import only types from `server-api`, plus the two
     * URL builders that make no request (`ApiEndpoints`, `getThemeAssetUrl`).
     * A rule name of its own, so it does not replace the core
     * `no-restricted-imports` options set above. The files still listed in
     * `ignores` are waiting for server-api-container-hooks; remove an entry
     * once its file is migrated, never add one.
     */
    basePath: workspaceRoot,
    files: ['apps/chat/src/**/*.{ts,tsx}'],
    ignores: [
      'apps/chat/src/{hooks,context,server-api}/**',
      '**/*.spec.ts',
      '**/*.spec.tsx',
      '**/tests/**',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: String.raw`(^|/)server-api(/(?!(base|themes\.api)$)[^/]+)?$`,
              allowTypeImports: true,
              message:
                'Call the backend from an app hook in apps/chat/src/hooks (or a context provider); import only types from server-api here.',
            },
            {
              regex: String.raw`(^|/)server-api/base$`,
              allowImportNames: ['ApiEndpoints'],
              allowTypeImports: true,
              message:
                'Only the ApiEndpoints URL constants may be imported from server-api/base outside hooks and contexts.',
            },
            {
              regex: String.raw`(^|/)server-api/themes\.api$`,
              allowImportNames: ['getThemeAssetUrl'],
              allowTypeImports: true,
              message:
                'Only the getThemeAssetUrl URL builder may be imported from server-api/themes.api outside hooks and contexts.',
            },
          ],
        },
      ],
    },
  },
  {
    /*
     * Consumer fixtures install packed lib tarballs into their own
     * node_modules, so their imports resolve to no Nx project or npm node and
     * `@nx/enforce-module-boundaries` skips them. Like any external host, a
     * fixture must not reach for the generated API client directly. This block
     * must come after the general one above, which also sets this rule.
     */
    basePath: workspaceRoot,
    files: ['tools/*-consumer-fixture/src/**/*.{ts,tsx,js,jsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            relativeImportExtensionPattern,
            {
              group: [
                '@epam/ai-dial-chat-api-client',
                '@epam/ai-dial-chat-api-client/*',
              ],
              message:
                'Consumer fixtures are external hosts: use the published lib APIs, not the generated DIAL Chat API client.',
            },
          ],
        },
      ],
    },
  },
  {
    /*
     * `chat-hooks` may take a feature lib's types, enums and pure functions to
     * build that lib's props, but never its hooks: it holds non-rendering
     * code only. Like the fixture block, this must follow the general block.
     */
    basePath: workspaceRoot,
    files: ['libs/chat-hooks/src/**/*.{ts,tsx}'],
    ignores: ['**/*.spec.*', '**/tests/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            relativeImportExtensionPattern,
            {
              group: uiLibPackageNames
                .filter((name) => !chatHooksDataPackageNames.includes(name))
                .flatMap((name) => [name, `${name}/*`]),
              importNamePattern: '^use[A-Z]',
              message:
                "chat-hooks may import a feature lib's types, enums and pure functions, not its hooks.",
            },
          ],
        },
      ],
    },
  },
  {
    /*
     * Among feature libs only `toolset-editor` imports `chat-hooks` (see
     * AGENTS.md "Library isolation"); any other feature lib takes behaviour
     * through props and callbacks instead.
     */
    basePath: workspaceRoot,
    files: ['libs/*/src/**/*.{ts,tsx}'],
    ignores: ['libs/chat-hooks/**', 'libs/toolset-editor/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            relativeImportExtensionPattern,
            {
              group: ['@epam/ai-dial-chat-hooks', '@epam/ai-dial-chat-hooks/*'],
              message:
                'Only toolset-editor among feature libs may import chat-hooks; take the behaviour through props or callbacks.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.cts',
      '**/*.mts',
      '**/*.js',
      '**/*.jsx',
      '**/*.cjs',
      '**/*.mjs',
    ],
    // Override or add rules here
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          args: 'after-used',
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    /*
     * React Testing Library rules apply only to spec files (this repo's
     * convention is co-located `*.spec.ts(x)`, never `*.test.ts(x)`).
     */
    files: ['**/*.spec.ts', '**/*.spec.tsx'],
    plugins: {
      'testing-library': testingLibrary,
      vitest,
    },
    rules: {
      ...testingLibrary.configs['flat/react'].rules,
      'vitest/require-top-level-describe': 'error',
      'vitest/expect-expect': [
        'error',
        /*
         * `expect*` covers local assertion helpers (`expectRejection(...)`);
         * `**.expect` covers supertest chains, including ones built by a
         * helper (`postCompletion().expect(503)`).
         */
        { assertFunctionNames: ['expect*', '**.expect'] },
      ],
    },
  },
  {
    // The TypeScript block above covers .ts/.tsx/.js/.jsx only
    files: ['**/*.{mjs,cjs,mts,cts}'],
    plugins: { '@stylistic': stylistic },
    rules: {
      '@stylistic/multiline-comment-style': ['error', 'starred-block'],
    },
  },
  prettierConfig,
];
