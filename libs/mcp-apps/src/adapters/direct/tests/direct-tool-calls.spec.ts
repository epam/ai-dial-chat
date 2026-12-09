import { describe, expect, it } from 'vitest';
import { McpDeploymentKind } from '../../../types/mcp-apps';
import { DIRECT_TOOL } from '../../tests/adapter-fixtures';
import { canReplayDirectCall } from '../direct-tool-calls';

const match = { ...DIRECT_TOOL, kind: McpDeploymentKind.Application };
const withRequired = (requiredArguments: string[]) => ({
  ...match,
  requiredArguments,
});

describe('canReplayDirectCall', () => {
  it('does not replay without arguments', () => {
    expect(canReplayDirectCall(match, undefined)).toBe(false);
  });

  it('replays recorded arguments', () => {
    expect(canReplayDirectCall(match, { query: 'a' })).toBe(true);
  });

  it('replays a recorded empty object when nothing is required', () => {
    expect(canReplayDirectCall(match, {})).toBe(true);
    expect(canReplayDirectCall(withRequired([]), {})).toBe(true);
  });

  it('does not replay a recorded empty object when an argument is required', () => {
    expect(canReplayDirectCall(withRequired(['query']), {})).toBe(false);
  });

  it('does not replay arguments that miss a required name', () => {
    expect(
      canReplayDirectCall(withRequired(['query', 'limit']), { query: 'a' }),
    ).toBe(false);
  });

  it('replays arguments that contain every required name', () => {
    expect(
      canReplayDirectCall(withRequired(['query']), { query: 'a', extra: 1 }),
    ).toBe(true);
  });

  it('does not treat an inherited property as a recorded required argument', () => {
    expect(canReplayDirectCall(withRequired(['toString']), {})).toBe(false);
  });
});
