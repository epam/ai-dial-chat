/** One `stories` entry of the Storybook main configuration. */
export interface LibraryStoriesEntry {
  directory: string;
  files: string;
  titlePrefix: string;
}

export const STORY_FILES_GLOB: string;

export function toTitlePrefix(libraryFolder: string): string;

export function getLibraryStoryEntries(
  libsDirectory: string,
  relativeLibsDirectory: string,
): LibraryStoriesEntry[];
