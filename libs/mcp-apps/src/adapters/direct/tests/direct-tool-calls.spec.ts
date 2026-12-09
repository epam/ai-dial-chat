import { describe, expect, it } from 'vitest';
import { McpDeploymentKind } from '../../../types/mcp-apps';
import { DIRECT_TOOL } from '../../tests/adapter-fixtures';
import { canReplayDirectCall } from '../direct-tool-calls';

const match = { ...DIRECT_TOOL, kind: McpDeploymentKind.Application };

describe('canReplayDirectCall', () => {
  it('does not replay without a seed', () => {
    expect(canReplayDirectCall(match, undefined)).toBe(false);
  });

  it('does not replay a seed without arguments', () => {
    expect(canReplayDirectCall(match, { toolResult: undefined })).toBe(false);
  });

  it('does not replay display-derived arguments', () => {
    expect(
      canReplayDirectCall(match, {
        toolInput: { query: 'a' },
        isDisplayDerived: true,
      }),
    ).toBe(false);
  });

  it('replays recorded arguments', () => {
    expect(canReplayDirectCall(match, { toolInput: { query: 'a' } })).toBe(
      true,
    );
  });

  it('replays a recorded empty object', () => {
    expect(canReplayDirectCall(match, { toolInput: {} })).toBe(true);
  });
});
