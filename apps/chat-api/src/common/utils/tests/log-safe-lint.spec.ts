import { join } from 'node:path';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/*
 * Lints in-memory `Logger` calls as if they lived in `apps/chat-api/src`, with
 * the project's own `eslint.config.mjs`, to prove the `no-restricted-syntax`
 * guard that keeps raw error objects, messages and stacks out of log lines.
 * No source file is written to disk.
 */
const PROJECT_ROOT = join(__dirname, '../../../..');
const PROBE_PATH = join(PROJECT_ROOT, 'src/__log-safety-probe__.ts');
/* Starting ESLint loads the whole workspace config, which takes seconds. */
const ESLINT_START_TIMEOUT_MS = 60_000;
const LINT_TIMEOUT_MS = 20_000;

const probeSource = (
  statement: string,
): string => `import { Logger } from '@nestjs/common';
import { describeErrorForLog, redactStackForLog } from './common/utils/log-safe';

export class LogSafetyProbe {
  private readonly logger = new Logger(LogSafetyProbe.name);

  run(err: unknown, result: { error: unknown }, logger?: Logger): void {
    ${statement}
  }
}
`;

describe('chat-api logger guard', () => {
  let eslint: ESLint;

  beforeAll(async () => {
    eslint = new ESLint({ cwd: PROJECT_ROOT });
    await eslint.lintText(probeSource(''), { filePath: PROBE_PATH });
  }, ESLINT_START_TIMEOUT_MS);

  const guardMessages = async (statement: string): Promise<string[]> => {
    const [result] = await eslint.lintText(probeSource(statement), {
      filePath: PROBE_PATH,
    });
    return result.messages
      .filter((message) => message.ruleId === 'no-restricted-syntax')
      .map((message) => message.message);
  };

  it.each([
    ['an error object argument', "this.logger.warn('failed', err);"],
    ['a raw message', 'this.logger.warn(`failed: ${(err as Error).message}`);'],
    ['a raw stack', "this.logger.error('failed', (err as Error).stack);"],
    ['String(err)', 'this.logger.warn(`failed: ${String(err)}`);'],
    ['an interpolated error', 'this.logger.warn(`failed: ${err}`);'],
    [
      'a JSON.stringify of an SDK error body',
      'this.logger.warn(`failed: ${JSON.stringify(result.error)}`);',
    ],
    ['a plain object argument', "logger?.warn('failed', { status: 502 });"],
    [
      'a raw stack on the static Logger',
      "Logger.error('failed', (err as Error).stack);",
    ],
  ])(
    'rejects %s',
    async (_label, statement) => {
      expect(await guardMessages(statement)).not.toEqual([]);
    },
    LINT_TIMEOUT_MS,
  );

  it.each([
    [
      'a summary with a redacted stack',
      'this.logger.error(`failed: ${describeErrorForLog(err)}`, redactStackForLog(err));',
    ],
    ['a string context', "Logger.log('started', 'Bootstrap');"],
  ])(
    'accepts %s',
    async (_label, statement) => {
      expect(await guardMessages(statement)).toEqual([]);
    },
    LINT_TIMEOUT_MS,
  );
});
