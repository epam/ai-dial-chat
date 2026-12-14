import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const conversationRoot = join(__dirname, '../..');
const sourceFiles = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory())
      return entry.name === 'tests' ? [] : sourceFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });

describe('conversation draft library isolation', () => {
  it('keeps browser storage, keys and host integrations outside the draft engine', () => {
    const files = [
      'conversation-draft',
      'useConversationComposerDraft',
      'useConversationDraftIds',
    ]
      .map((name) => join(conversationRoot, name))
      .filter(existsSync)
      .flatMap(sourceFiles);
    const forbidden =
      /\b(?:sessionStorage|localStorage)\b|conversationDrafts:|['"](?:apps\/|@\/|react-i18next|@epam\/ai-dial-chat-api-client)|from\s+['"][^'"]*(?:context\/|server-api\/|routing\/)/;
    const offenders = files
      .filter((file) => forbidden.test(readFileSync(file, 'utf8')))
      .map((file) => relative(conversationRoot, file));
    expect(offenders).toEqual([]);
  });
});
