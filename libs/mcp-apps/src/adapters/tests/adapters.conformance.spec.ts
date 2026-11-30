import type { Message } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import { McpAppToolDiscovery } from '../../types/mcp-apps';
import { findMcpAppForMessage } from '../../utils/mcp-app';
import {
  extractToolCallsForDiscovery,
  TOOL_CALL_ADAPTERS,
} from '../tool-calls';
import {
  ADAPTER_CASES,
  DIRECT_TOOL,
  MALFORMED_MESSAGES,
  makeAssistantMessage,
} from './adapter-fixtures';

/**
 * Freezes a value and everything inside it, so an adapter that modifies its
 * input throws instead of silently changing the message.
 * @param value - the value to freeze
 */
const deepFreeze = <T>(value: T): T => {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

const allSamples = ADAPTER_CASES.flatMap((adapter) =>
  adapter.samples.map((sample) => ({ adapter: adapter.name, ...sample })),
);

describe.each(ADAPTER_CASES)('tool-call adapter: $name', (adapter) => {
  it.each(adapter.samples)(
    'recovers the finished calls of $description',
    ({ message, finishedNames }) => {
      const finished = adapter
        .extract(message)
        .filter((call) => call.result != null)
        .map((call) => call.name);

      expect(finished).toEqual(finishedNames);
    },
  );

  it.each(allSamples.filter((sample) => sample.adapter !== adapter.name))(
    'recovers nothing from the $adapter sample ($description)',
    ({ message }) => {
      expect(adapter.extract(message)).toEqual([]);
    },
  );

  it.each(MALFORMED_MESSAGES)(
    'does not throw for a message with $description',
    ({ message }) => {
      expect(() => adapter.extract(message)).not.toThrow();
    },
  );

  it.each(adapter.samples)(
    'does not modify the message it reads ($description)',
    ({ message }) => {
      const frozen = deepFreeze(structuredClone(message));

      expect(() =>
        adapter.extract(frozen).forEach((call) => call.getStructuredResult?.()),
      ).not.toThrow();
    },
  );

  it.each(adapter.samples)(
    'returns equal results when called twice ($description)',
    ({ message }) => {
      const summarize = () =>
        adapter.extract(message).map((call) => ({
          name: call.name,
          args: call.args,
          result: call.result,
          structured: call.getStructuredResult?.(),
        }));

      expect(summarize()).toEqual(summarize());
    },
  );
});

describe('adapter coverage', () => {
  it('has a conformance case for every discovery kind that reads its own adapter', () => {
    const covered = new Set(ADAPTER_CASES.map((adapter) => adapter.discovery));
    const withOwnAdapter = Object.values(McpAppToolDiscovery).filter(
      (discovery) => discovery !== McpAppToolDiscovery.Direct,
    );

    expect(withOwnAdapter.filter((kind) => !covered.has(kind))).toEqual([]);
  });

  it('has a conformance case for every registered tool-call adapter', () => {
    expect(new Set(ADAPTER_CASES.map((adapter) => adapter.extract))).toEqual(
      new Set(TOOL_CALL_ADAPTERS),
    );
  });

  it.each(ADAPTER_CASES)(
    'routes the $discovery discovery kind to the $name adapter',
    (adapter) => {
      const [{ message }] = adapter.samples;

      expect(
        extractToolCallsForDiscovery(message, adapter.discovery).map(
          (call) => call.name,
        ),
      ).toEqual(adapter.extract(message).map((call) => call.name));
    },
  );
});

/**
 * Returns the tool of the adapter case with the given name.
 * @param name - adapter case name
 */
const toolOf = (name: string) => {
  const adapter = ADAPTER_CASES.find((candidate) => candidate.name === name);
  if (adapter == null) throw new Error(`Unknown adapter case: ${name}`);
  return adapter.tool;
};

/* The documented order in which discovery kinds win when one message matches several. */
const EXPECTED_MATCH_ORDER = [
  McpAppToolDiscovery.Direct,
  McpAppToolDiscovery.Configured,
  McpAppToolDiscovery.Indirect,
];

describe('matching across adapters', () => {
  const allTools = ADAPTER_CASES.map((adapter) => adapter.tool);

  it.each(allSamples)(
    'matches the $adapter tool for its sample ($description), in any tool order',
    ({ adapter: name, message }) => {
      const expected = toolOf(name);

      expect(findMcpAppForMessage(message, allTools)).toBe(expected);
      expect(findMcpAppForMessage(message, [...allTools].reverse())).toBe(
        expected,
      );
    },
  );

  it.each(allSamples)(
    'does not match the tools of the other kinds for the $adapter sample ($description)',
    ({ adapter: name, message }) => {
      const others = ADAPTER_CASES.filter((c) => c.name !== name).map(
        (c) => c.tool,
      );

      expect(findMcpAppForMessage(message, others)).toBeUndefined();
    },
  );

  it.each(allSamples)(
    'keeps the match for the $adapter sample ($description) when later metadata arrives',
    ({ adapter: name, message }) => {
      const expected = toolOf(name);
      const customContent = (message.custom_content ?? {}) as {
        stages?: unknown[];
        state?: object;
      };
      const later: Message = makeAssistantMessage({
        ...customContent,
        stages: [
          ...(customContent.stages ?? []),
          {
            index: 9,
            name: 'Saving (0.7s, Start: 12:46:00)',
            status: 'completed',
          },
          { index: 10, name: 'Usage', status: 'completed', content: 'done' },
        ],
        state: { v: 1, run_id: 'run-1', ...(customContent.state ?? {}) },
      });

      expect(findMcpAppForMessage(later, allTools)).toBe(expected);
    },
  );

  it('resolves a message that carries two kinds of tool calls to the same tool in any tool order', () => {
    for (const first of ADAPTER_CASES) {
      for (const second of ADAPTER_CASES) {
        if (first === second) continue;
        const message = makeAssistantMessage({
          ...(first.samples[0].message.custom_content ?? {}),
          ...(second.samples[0].message.custom_content ?? {}),
        });
        const winner = EXPECTED_MATCH_ORDER.find(
          (kind) => kind === first.discovery || kind === second.discovery,
        );
        const expected = [first, second].find(
          (adapter) => adapter.discovery === winner,
        )?.tool;

        expect(findMcpAppForMessage(message, allTools)).toBe(expected);
        expect(findMcpAppForMessage(message, [...allTools].reverse())).toBe(
          expected,
        );
      }
    }
  });

  describe('direct tools', () => {
    const loopSample = ADAPTER_CASES[1].samples[0].message;
    const quickAppSample = ADAPTER_CASES[0].samples[0].message;

    it('prefers a direct tool over configured and indirect tools that also match, in any tool order', () => {
      const tools = [...allTools, DIRECT_TOOL];

      expect(findMcpAppForMessage(loopSample, tools)).toBe(DIRECT_TOOL);
      expect(findMcpAppForMessage(loopSample, [...tools].reverse())).toBe(
        DIRECT_TOOL,
      );
    });

    it('matches a direct tool by name through the first adapter that finds calls', () => {
      const directQuickAppTool = {
        ...DIRECT_TOOL,
        toolName: ADAPTER_CASES[0].tool.toolName,
      };

      expect(
        findMcpAppForMessage(quickAppSample, [
          ADAPTER_CASES[0].tool,
          directQuickAppTool,
        ]),
      ).toBe(directQuickAppTool);
    });

    it('falls back to the direct tool when no call matches', () => {
      expect(
        findMcpAppForMessage(makeAssistantMessage(), [
          ...allTools,
          DIRECT_TOOL,
        ]),
      ).toBe(DIRECT_TOOL);
    });
  });
});
