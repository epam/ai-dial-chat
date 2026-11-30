import type { Message } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import { McpAppToolDiscovery } from '../../types/mcp-apps';
import { findMcpAppForMessage } from '../../utils/mcp-app';
import { extractToolCallsForDiscovery } from '../tool-calls';
import {
  ADAPTER_CASES,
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

  it('does not modify the message it reads', () => {
    const [{ message }] = adapter.samples;
    const frozen = deepFreeze(structuredClone(message));

    expect(() => adapter.extract(frozen)).not.toThrow();
  });

  it('returns equal results when called twice', () => {
    const [{ message }] = adapter.samples;

    expect(
      adapter.extract(message).map(({ name, args, result }) => ({
        name,
        args,
        result,
      })),
    ).toEqual(
      adapter.extract(message).map(({ name, args, result }) => ({
        name,
        args,
        result,
      })),
    );
  });
});

describe('adapter coverage', () => {
  it('has a conformance case for every discovery kind that reads its own adapter', () => {
    const covered = new Set(ADAPTER_CASES.map((adapter) => adapter.discovery));
    const withOwnAdapter = Object.values(McpAppToolDiscovery).filter(
      (discovery) => discovery !== McpAppToolDiscovery.Direct,
    );

    expect(withOwnAdapter.filter((kind) => !covered.has(kind))).toEqual([]);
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
});
