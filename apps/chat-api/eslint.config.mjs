import baseConfig from '../../eslint.config.mjs';

/*
 * A `Logger` call: `this.logger.x(...)`, `logger.x(...)`, `logger?.x(...)` or
 * the static `Logger.x(...)`.
 */
const LOGGER_CALL =
  "CallExpression[callee.property.name=/^(log|warn|error|fatal|debug|verbose)$/]:matches([callee.object.name=/^(logger|Logger)$/], [callee.object.property.name='logger'])";
/* A name that holds a caught error or an SDK error result. */
const ERROR_NAME = '/^(e|err|error|exception)$|(Err|Error)$/';
const HTTP_BOUNDARY_HINT =
  "chat-api's HTTP seam is `src/http/index.ts` (`HttpRequest`, `HttpResponse` and their operations); only `src/http/express/**`, `bootstrap.ts` and the `src/app/` serving modules know the adapter (openspec chat-api-http-adapter-boundary)";
const LOG_SAFE_HINT =
  'describe it with describeErrorForLog / describeUpstreamErrorBodyForLog / describeUpstreamFailureForLog and pass a stack only as redactStackForLog(err), from src/common/utils/log-safe.ts (openspec observability-telemetry "chat-api logs failures as one safe string")';

/*
 * Syntax guards of every production file. The HTTP-boundary block below spreads
 * them again: ESLint flat config replaces a rule's options per file, so a block
 * that set only its own entries would silently drop these.
 */
const PRODUCTION_SYNTAX_RESTRICTIONS = [
  {
    selector: `${LOGGER_CALL} MemberExpression[property.name=/^(message|stack)$/]`,
    message: `Do not log a raw \`.message\` or \`.stack\`: ${LOG_SAFE_HINT}.`,
  },
  {
    selector: `${LOGGER_CALL} CallExpression[callee.name='String'][arguments.0.name=${ERROR_NAME}]`,
    message: `Do not log \`String(err)\`: ${LOG_SAFE_HINT}.`,
  },
  {
    selector: `${LOGGER_CALL} TemplateLiteral > Identifier[name=${ERROR_NAME}]`,
    message: `Do not interpolate an error into a log line: ${LOG_SAFE_HINT}.`,
  },
  {
    selector: `${LOGGER_CALL} CallExpression[callee.object.name='JSON'][callee.property.name='stringify']:matches([arguments.0.name=${ERROR_NAME}], [arguments.0.property.name='error'])`,
    message: `Do not log a JSON.stringify of an error or error body: ${LOG_SAFE_HINT}.`,
  },
  {
    selector: `${LOGGER_CALL} > :matches(:nth-child(2), :nth-child(3)):not(Literal, TemplateLiteral, CallExpression[callee.name='redactStackForLog'])`,
    message: `Pass the logger one string message, then at most redactStackForLog(err): ${LOG_SAFE_HINT}.`,
  },
  /*
   * Shares this entry with the logger guard: ESLint flat config replaces
   * a rule's options, so a second entry for these files would drop one.
   */
  {
    selector:
      ":matches(TSAsExpression, TSTypeAssertion)[typeAnnotation.type='TSStringKeyword']",
    message:
      'Do not assert `as string`: narrow with a type predicate, an assertion function, a typed local or String(…). An SDK type gap keeps its cast in one named helper (openspec chat-api-code-conventions "chat-api production code has no `as string`").',
  },
];

/* Packages that only the HTTP edge imports. */
const HTTP_EDGE_PACKAGES = [
  'express',
  'express-serve-static-core',
  'multer',
  'cookie-parser',
  'compression',
  '@nestjs/platform-express',
];
/*
 * esquery uses slash as a delimiter. Match literal path separators with
 * their hex escape, including in scoped packages.
 */
const edgePackages = HTTP_EDGE_PACKAGES.map((name) =>
  name.replaceAll('/', '\\x2f'),
).join('|');
const adapterPath = String.raw`(.*\x2fhttp|[.])\x2fexpress(\x2f|$)`;
const HTTP_EDGE_IMPORT_REGEX = `/^((${edgePackages})$|${adapterPath})/`;

const HTTP_EXPRESS_DIR_IMPORTS = {
  group: ['**/http/express', '**/http/express/**'],
  message: `Import the seam from \`http/index.ts\`, never from \`http/express/\`: ${HTTP_BOUNDARY_HINT}.`,
};
/* `src/http/*.ts` reaches the adapter as `./express/…`, which the group above does not match. */
const HTTP_EXPRESS_SIBLING_IMPORTS = {
  group: ['./express', './express/**'],
  message: `Only \`http/index.ts\` re-exports the adapter; import the seam from it, never from \`./express/\`: ${HTTP_BOUNDARY_HINT}.`,
};

/** The HTTP-edge import ban, with the given relative-path pattern groups. */
const httpEdgeImportsRule = (patterns) => [
  'error',
  {
    paths: [
      {
        name: '@nestjs/common',
        importNames: ['UploadedFile', 'UploadedFiles'],
        message:
          'Use UploadedDiskFile, UploadedMemoryFile or UploadedMemoryFiles from the HTTP seam.',
      },
      ...HTTP_EDGE_PACKAGES.map((name) => ({
        name,
        allowTypeImports: false,
        message: `Import \`${name}\` only at the HTTP edge: ${HTTP_BOUNDARY_HINT}.`,
      })),
    ],
    patterns,
  },
];

/*
 * What `no-restricted-imports` does not see: an inline `import('express').Request`
 * type, a dynamic `import('express')` and the `Express` global namespace.
 * `require('express')` is already refused by the `no-restricted-globals` block below.
 */
const HTTP_EDGE_SYNTAX_RESTRICTIONS = [
  {
    selector: `TSImportType[argument.literal.value=${HTTP_EDGE_IMPORT_REGEX}]`,
    message: `Do not reference the HTTP adapter in an inline \`import()\` type: ${HTTP_BOUNDARY_HINT}.`,
  },
  {
    selector: `ImportExpression[source.value=${HTTP_EDGE_IMPORT_REGEX}], ImportExpression > TemplateLiteral[expressions.length=0][quasis.0.value.cooked=${HTTP_EDGE_IMPORT_REGEX}]`,
    message: `Do not import the HTTP adapter dynamically: ${HTTP_BOUNDARY_HINT}.`,
  },
  {
    selector:
      "TSQualifiedName[left.type='Identifier'][left.name='Express'], :matches(TSInterfaceHeritage, TSClassImplements) MemberExpression[object.name='Express']",
    message: `Do not name the \`Express\` namespace (\`Express.Multer.File\`, \`Express.Locals\`): use \`UploadedDiskFile\`, \`UploadedMemoryFile\` or \`HttpRequest\` from \`http/index.ts\`: ${HTTP_BOUNDARY_HINT}.`,
  },
];

export default [
  ...baseConfig,
  {
    files: ['src/**/*.ts'],
    rules: {
      // Nested conditionals read as early returns, `if`/`else` or named helpers.
      'no-nested-ternary': 'error',
    },
  },
  {
    /*
     * `ConsoleLogger` prints every enumerable property of an object argument,
     * and an error's message or stack can carry a token, so a failure reaches
     * the logger only through the `log-safe.ts` summaries.
     */
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts', 'src/**/tests/**'],
    rules: {
      'no-restricted-syntax': ['error', ...PRODUCTION_SYNTAX_RESTRICTIONS],
    },
  },
  {
    /*
     * Domain code compiles against chat-api's own HTTP types. The Express
     * adapter, its middleware and its multipart parsers stay at the edge.
     */
    files: ['src/**/*.ts'],
    ignores: [
      'src/**/*.spec.ts',
      'src/**/tests/**',
      'src/bootstrap.ts',
      'src/http/express/**',
      'src/app/precompressed-assets.ts',
      'src/app/response-compression.ts',
      'src/app/static-assets.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': httpEdgeImportsRule([
        HTTP_EXPRESS_DIR_IMPORTS,
        HTTP_EXPRESS_SIBLING_IMPORTS,
      ]),
      'no-restricted-syntax': [
        'error',
        ...PRODUCTION_SYNTAX_RESTRICTIONS,
        ...HTTP_EDGE_SYNTAX_RESTRICTIONS,
      ],
    },
  },
  {
    /*
     * The seam's barrel is the one file outside `http/express/` that re-exports
     * the adapter, so only it may import `./express/…` by a relative path.
     */
    files: ['src/http/index.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': httpEdgeImportsRule([
        HTTP_EXPRESS_DIR_IMPORTS,
      ]),
    },
  },
  {
    /* The launcher is plain CommonJS that Node runs as `dist/main.js` (design D2). */
    files: ['launcher/**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    /*
     * `src` ships as a native ES module bundle (`dist/app.mjs`), where the CommonJS
     * globals do not exist. Specs, test fixtures and the swc-node generator scripts
     * still run as CommonJS.
     */
    files: ['src/**/*.ts'],
    ignores: [
      'src/**/*.spec.ts',
      'src/**/tests/**',
      'src/openapi-spec.ts',
      'src/managed-config-schema.ts',
    ],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['__dirname', '__filename', 'require'].map((name) => ({
          name,
          message: `\`${name}\` does not exist in the ES module bundle; use import.meta.dirname, import.meta.filename or an import.`,
        })),
      ],
    },
  },
];
