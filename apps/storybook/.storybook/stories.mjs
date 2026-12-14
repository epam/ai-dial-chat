/*
 * Builds the `stories` entries of the Storybook configuration. A plain `.mjs`
 * module: Storybook loads `main.ts` with Node's native ESM loader, which needs
 * a real file extension on relative imports.
 */
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Story files Storybook picks up inside a library's `src` tree. */
export const STORY_FILES_GLOB = '**/*.stories.@(ts|tsx)';

const STORY_FILE_PATTERN = /\.stories\.(ts|tsx)$/;

/** Turns a library folder name into its sidebar group: `chat-shared` -> `Chat Shared`. */
export const toTitlePrefix = (libraryFolder) =>
  libraryFolder
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const hasStories = (sourceDirectory) =>
  existsSync(sourceDirectory) &&
  readdirSync(sourceDirectory, { recursive: true }).some((file) =>
    STORY_FILE_PATTERN.test(String(file)),
  );

/**
 * One entry per `libs/*` folder whose `src` tree holds a story file, so a
 * library with stories shows up without touching the Storybook configuration
 * and one without adds nothing (Storybook warns about every empty pattern).
 * A library's first story needs a Storybook restart to be picked up.
 *
 * @param {string} libsDirectory absolute path of the workspace `libs` folder
 * @param {string} relativeLibsDirectory the same folder, relative to `.storybook/`
 */
export const getLibraryStoryEntries = (libsDirectory, relativeLibsDirectory) =>
  readdirSync(libsDirectory, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        hasStories(join(libsDirectory, entry.name, 'src')),
    )
    .map((entry) => entry.name)
    .sort()
    .map((libraryFolder) => ({
      directory: `${relativeLibsDirectory}/${libraryFolder}/src`,
      files: STORY_FILES_GLOB,
      titlePrefix: toTitlePrefix(libraryFolder),
    }));
