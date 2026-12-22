/*
 * Story files must never reach a lib's declaration build. Every
 * libs/<lib>/tsconfig.lib.json therefore excludes the stories folder and every
 * `*.stories.*` file; `lib-stories-excluded.spec.mjs` fails for a lib that does
 * not.
 */

/** Entries every `libs/<lib>/tsconfig.lib.json` carries in its `exclude`. */
export const REQUIRED_STORY_EXCLUDES = [
  'src/stories/**',
  '**/*.stories.ts',
  '**/*.stories.js',
  '**/*.stories.jsx',
  '**/*.stories.tsx',
];

/**
 * Returns the required story excludes that a `tsconfig.lib.json` text lacks.
 *
 * @param {string} tsconfigText Contents of the lib's `tsconfig.lib.json`.
 * @returns {string[]} The missing entries; empty when the lib is covered.
 */
export const findMissingStoryExcludes = (tsconfigText) => {
  const { exclude = [] } = JSON.parse(tsconfigText);
  return REQUIRED_STORY_EXCLUDES.filter((entry) => !exclude.includes(entry));
};
