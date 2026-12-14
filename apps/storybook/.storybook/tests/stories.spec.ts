import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getLibraryStoryEntries,
  STORY_FILES_GLOB,
  toTitlePrefix,
} from '../stories.mjs';

describe('toTitlePrefix', () => {
  it.each([
    ['celebrations', 'Celebrations'],
    ['chat-shared', 'Chat Shared'],
    ['mcp-apps', 'Mcp Apps'],
  ])('turns %s into %s', (folder, prefix) => {
    expect(toTitlePrefix(folder)).toBe(prefix);
  });
});

describe('getLibraryStoryEntries', () => {
  let libs: string;

  const addFile = (relativePath: string) => {
    const file = join(libs, relativePath);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
  };

  beforeEach(() => {
    libs = mkdtempSync(join(tmpdir(), 'storybook-libs-'));
  });

  afterEach(() => {
    rmSync(libs, { recursive: true, force: true });
  });

  it('returns one sorted entry per library whose src tree has a story', () => {
    addFile('sidebar/src/Sidebar/Sidebar.stories.tsx');
    addFile('chat-shared/src/deep/er/Thing.stories.ts');

    expect(getLibraryStoryEntries(libs, '../../../libs')).toEqual([
      {
        directory: '../../../libs/chat-shared/src',
        files: STORY_FILES_GLOB,
        titlePrefix: 'Chat Shared',
      },
      {
        directory: '../../../libs/sidebar/src',
        files: STORY_FILES_GLOB,
        titlePrefix: 'Sidebar',
      },
    ]);
  });

  it('skips folders without a src tree', () => {
    mkdirSync(join(libs, 'ai-dial-kit'), { recursive: true });
    addFile('catalog/src/Catalog.stories.tsx');

    expect(
      getLibraryStoryEntries(libs, '../../../libs').map(
        (entry) => entry.titlePrefix,
      ),
    ).toEqual(['Catalog']);
  });

  it('skips libraries with no story file', () => {
    addFile('prompts/src/Prompts.tsx');
    addFile('prompts/src/Prompts.spec.tsx');

    expect(getLibraryStoryEntries(libs, '../../../libs')).toEqual([]);
  });
});
