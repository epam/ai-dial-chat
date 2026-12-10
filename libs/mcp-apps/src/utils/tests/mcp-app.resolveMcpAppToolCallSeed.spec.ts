import { describe, expect, it } from 'vitest';
import { makeAssistantMessage } from '../../adapters/tests/adapter-fixtures';
import { McpAppToolDiscovery } from '../../types/mcp-apps';
import { resolveMcpAppToolCallSeed } from '../mcp-app';

const NAME = 'Entity_Lookup_show_entity_card';

/**
 * Builds a message whose `state` holds the given calls in order.
 * @param calls - calls with their arguments and, when finished, a result
 */
const makeMessage = (
  calls: Array<{ id: string; args: Record<string, unknown>; result?: string }>,
) =>
  makeAssistantMessage({
    state: {
      tool_messages: calls.flatMap(({ id, args, result }) => [
        { type: 'ai', tool_calls: [{ id, name: NAME, args }] },
        ...(result == null
          ? []
          : [{ type: 'tool', tool_call_id: id, content: result }]),
      ]),
    },
  });

const seedOf = (message: ReturnType<typeof makeMessage>) =>
  resolveMcpAppToolCallSeed(message, NAME, McpAppToolDiscovery.Indirect);

describe('resolveMcpAppToolCallSeed', () => {
  it('seeds from the finished call when a later call of the same tool is still running', () => {
    const seed = seedOf(
      makeMessage([
        { id: 'call_1', args: { id: 'a' }, result: 'first' },
        { id: 'call_2', args: { id: 'b' } },
      ]),
    );

    expect(seed?.toolInput).toEqual({ id: 'a' });
    expect(seed?.toolResult?.content).toEqual([
      { type: 'text', text: 'first' },
    ]);
  });

  it('seeds from the last finished call when several calls finished', () => {
    const seed = seedOf(
      makeMessage([
        { id: 'call_1', args: { id: 'a' }, result: 'first' },
        { id: 'call_2', args: { id: 'b' }, result: 'second' },
      ]),
    );

    expect(seed?.toolInput).toEqual({ id: 'b' });
    expect(seed?.toolResult?.content).toEqual([
      { type: 'text', text: 'second' },
    ]);
  });

  it('returns undefined when no call of the tool has finished', () => {
    expect(
      seedOf(makeMessage([{ id: 'call_1', args: { id: 'a' } }])),
    ).toBeUndefined();
  });
});
