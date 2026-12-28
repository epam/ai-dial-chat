import type { DeploymentConfigurationSchema } from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  getOrchestratorModelDefault,
  getOrchestratorModelOptions,
} from '../orchestrator-model-option';

const twoOptionSchema: DeploymentConfigurationSchema = {
  properties: {
    orchestrator_model: {
      oneOf: [
        { const: 'gpt-4o', title: 'GPT-4o' },
        { const: 'claude-sonnet-5-5', title: 'Claude Sonnet' },
      ],
      default: 'gpt-4o',
    },
  },
};

describe('getOrchestratorModelOptions', () => {
  it('extracts two or more valid options', () => {
    expect(getOrchestratorModelOptions(twoOptionSchema)).toEqual([
      { const: 'gpt-4o', title: 'GPT-4o' },
      { const: 'claude-sonnet-5-5', title: 'Claude Sonnet' },
    ]);
  });

  it('returns an empty array when the schema is null', () => {
    expect(getOrchestratorModelOptions(null)).toEqual([]);
  });

  it('returns an empty array when properties has no orchestrator_model key', () => {
    expect(getOrchestratorModelOptions({ properties: {} })).toEqual([]);
  });

  it('returns an empty array when oneOf is absent', () => {
    expect(
      getOrchestratorModelOptions({
        properties: { orchestrator_model: { default: 'gpt-4o' } },
      }),
    ).toEqual([]);
  });

  it('returns an empty array when oneOf is not an array', () => {
    expect(
      getOrchestratorModelOptions({
        properties: {
          orchestrator_model: { oneOf: 'gpt-4o' as unknown as unknown[] },
        },
      }),
    ).toEqual([]);
  });

  it('ignores an entry lacking a string const', () => {
    expect(
      getOrchestratorModelOptions({
        properties: {
          orchestrator_model: {
            oneOf: [
              { title: 'GPT-4o' },
              { const: 'claude-sonnet-5-5', title: 'Claude Sonnet' },
            ],
          },
        },
      }),
    ).toEqual([]);
  });

  it('treats a single-option schema like no options', () => {
    expect(
      getOrchestratorModelOptions({
        properties: {
          orchestrator_model: {
            oneOf: [{ const: 'gpt-4o', title: 'GPT-4o' }],
          },
        },
      }),
    ).toEqual([]);
  });
});

describe('getOrchestratorModelDefault', () => {
  it('returns the default option id when it matches an extracted option', () => {
    expect(getOrchestratorModelDefault(twoOptionSchema)).toBe('gpt-4o');
  });

  it('returns undefined when there are no options', () => {
    expect(getOrchestratorModelDefault(null)).toBeUndefined();
  });

  it('returns undefined when default matches none of the options', () => {
    expect(
      getOrchestratorModelDefault({
        properties: {
          orchestrator_model: {
            oneOf: [
              { const: 'gpt-4o', title: 'GPT-4o' },
              { const: 'claude-sonnet-5-5', title: 'Claude Sonnet' },
            ],
            default: 'unknown-model',
          },
        },
      }),
    ).toBeUndefined();
  });
});
