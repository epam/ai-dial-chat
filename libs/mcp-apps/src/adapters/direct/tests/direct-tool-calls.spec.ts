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

  it('does not replay a recorded empty object when an argument is required', () => {
    const required = { ...match, requiredArguments: ['query'] };

    expect(canReplayDirectCall(required, { toolInput: {} })).toBe(false);
  });

  it('does not replay arguments that miss a required name', () => {
    const required = { ...match, requiredArguments: ['query', 'limit'] };

    expect(canReplayDirectCall(required, { toolInput: { query: 'a' } })).toBe(
      false,
    );
  });

  it('replays arguments that contain every required name', () => {
    const required = { ...match, requiredArguments: ['query'] };

    expect(
      canReplayDirectCall(required, { toolInput: { query: 'a', extra: 1 } }),
    ).toBe(true);
  });

  it('replays a recorded empty object when the required list is empty', () => {
    const required = { ...match, requiredArguments: [] };

    expect(canReplayDirectCall(required, { toolInput: {} })).toBe(true);
  });

  it('does not treat an inherited property as a recorded required argument', () => {
    const required = { ...match, requiredArguments: ['toString'] };

    expect(canReplayDirectCall(required, { toolInput: {} })).toBe(false);
  });
});
