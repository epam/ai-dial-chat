import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HIDDEN_FILE } from '../dial.constants';

/*
 * chat-api keeps its own copy of the empty-folder marker name so this
 * Node-only service does not import the browser-facing chat-shared package.
 * Importing `@epam/ai-dial-chat-shared` would resolve to its built `dist`, so
 * the comparison reads the lib's source constant instead.
 */
const LIB_CONSTANTS_PATH = join(
  __dirname,
  '../../../../../libs/chat-shared/src/constants/dial.ts',
);

describe('HIDDEN_FILE', () => {
  it('matches HIDDEN_FILE in @epam/ai-dial-chat-shared', () => {
    const source = readFileSync(LIB_CONSTANTS_PATH, 'utf-8');
    const match = source.match(/export const HIDDEN_FILE\s*=\s*'([^']+)'/);

    expect(
      match?.[1],
      'HIDDEN_FILE is missing from libs/chat-shared/src/constants/dial.ts or differs from chat-api',
    ).toBe(HIDDEN_FILE);
  });
});
