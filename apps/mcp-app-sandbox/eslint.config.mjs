import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    /* The launcher is plain CommonJS that Node runs as `dist/main.js` (design D2). */
    files: ['launcher/**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    /*
     * `src` ships as a native ES module bundle (`dist/app.mjs`), where the CommonJS
     * globals do not exist. Specs and test fixtures stay out of it.
     */
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts', 'src/**/tests/**'],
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
