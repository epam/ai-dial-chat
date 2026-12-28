import { describe, expect, it } from 'vitest';
import type {
  DeploymentConfigurationSchemaProperty,
  OrchestratorModelOption,
} from '../deployment-configuration';

describe('deployment-configuration type shapes', () => {
  it('assigns a backend-shaped orchestrator_model oneOf entry without casting', () => {
    const option: OrchestratorModelOption = {
      const: 'claude-sonnet-5-5',
      title: 'Claude Sonnet',
    };

    expect(option.const).toBe('claude-sonnet-5-5');
  });

  it('accepts OrchestratorModelOption entries as a property oneOf array', () => {
    const property: DeploymentConfigurationSchemaProperty = {
      title: 'Model',
      type: 'string',
      default: 'gpt-4o',
      oneOf: [
        { const: 'gpt-4o', title: 'GPT-4o' },
        { const: 'claude-sonnet-5-5', title: 'Claude Sonnet' },
      ],
    };

    expect(property.oneOf).toHaveLength(2);
  });
});
