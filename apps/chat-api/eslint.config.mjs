import baseConfig from '../../eslint.config.mjs';

/*
 * A `Logger` call: `this.logger.x(...)`, `logger.x(...)`, `logger?.x(...)` or
 * the static `Logger.x(...)`.
 */
const LOGGER_CALL =
  "CallExpression[callee.property.name=/^(log|warn|error|fatal|debug|verbose)$/]:matches([callee.object.name=/^(logger|Logger)$/], [callee.object.property.name='logger'])";
/* A name that holds a caught error or an SDK error result. */
const ERROR_NAME = '/^(e|err|error|exception)$|(Err|Error)$/';
const LOG_SAFE_HINT =
  'describe it with describeErrorForLog / describeUpstreamErrorBodyForLog / describeUpstreamFailureForLog and pass a stack only as redactStackForLog(err), from src/common/utils/log-safe.ts (openspec observability-telemetry "chat-api logs failures as one safe string")';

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
      'no-restricted-syntax': [
        'error',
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
      ],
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
