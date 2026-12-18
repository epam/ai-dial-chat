import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  type UseOrchestratorModelPickerParams,
  useOrchestratorModelPicker,
} from '../useOrchestratorModelPicker';

const twoOptionsConfiguration = {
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

const makeParams = (
  overrides: Partial<UseOrchestratorModelPickerParams>,
): UseOrchestratorModelPickerParams => ({
  selectedItemId: 'deploy-1',
  selectedDeploymentConfiguration: twoOptionsConfiguration,
  ...overrides,
});

describe('useOrchestratorModelPicker', () => {
  it('initialises the pick to the schema default when a multi-model deployment is selected', () => {
    const { result } = renderHook(() =>
      useOrchestratorModelPicker(makeParams({})),
    );

    expect(result.current.orchestratorModelOptions).toHaveLength(2);
    expect(result.current.selectedOrchestratorModelId).toBe('gpt-4o');
    expect(result.current.orchestratorModelConfigurationValue).toEqual({
      orchestrator_model: 'gpt-4o',
    });
  });

  it('has no pick and no configuration value when the deployment offers no options', () => {
    const { result } = renderHook(() =>
      useOrchestratorModelPicker(
        makeParams({ selectedDeploymentConfiguration: null }),
      ),
    );

    expect(result.current.orchestratorModelOptions).toHaveLength(0);
    expect(result.current.selectedOrchestratorModelId).toBeUndefined();
    expect(result.current.orchestratorModelConfigurationValue).toBeUndefined();
  });

  it('onOrchestratorModelChange updates the pick to a valid option', () => {
    const { result } = renderHook(() =>
      useOrchestratorModelPicker(makeParams({})),
    );

    act(() => {
      result.current.onOrchestratorModelChange('claude-sonnet-5-5');
    });

    expect(result.current.selectedOrchestratorModelId).toBe(
      'claude-sonnet-5-5',
    );
    expect(result.current.orchestratorModelConfigurationValue).toEqual({
      orchestrator_model: 'claude-sonnet-5-5',
    });
  });

  it('onOrchestratorModelChange ignores an id that is not one of the options', () => {
    const { result } = renderHook(() =>
      useOrchestratorModelPicker(makeParams({})),
    );

    act(() => {
      result.current.onOrchestratorModelChange('unknown-model');
    });

    expect(result.current.selectedOrchestratorModelId).toBe('gpt-4o');
  });

  it('reinitializes the pick from the new deployment default when selectedItemId changes', () => {
    const initial = makeParams({});
    const { result, rerender } = renderHook(
      (props: UseOrchestratorModelPickerParams) =>
        useOrchestratorModelPicker(props),
      { initialProps: initial },
    );

    act(() => {
      result.current.onOrchestratorModelChange('claude-sonnet-5-5');
    });
    expect(result.current.selectedOrchestratorModelId).toBe(
      'claude-sonnet-5-5',
    );

    rerender(
      makeParams({
        selectedItemId: 'deploy-2',
        selectedDeploymentConfiguration: {
          properties: {
            orchestrator_model: {
              oneOf: [
                { const: 'gpt-4o', title: 'GPT-4o' },
                { const: 'o3', title: 'o3' },
              ],
              default: 'o3',
            },
          },
        },
      }),
    );

    expect(result.current.selectedOrchestratorModelId).toBe('o3');
  });

  it('restoreOrchestratorModelSelection sets the pick from a persisted configuration value', () => {
    const { result } = renderHook(() =>
      useOrchestratorModelPicker(makeParams({})),
    );

    act(() => {
      result.current.restoreOrchestratorModelSelection({
        orchestrator_model: 'claude-sonnet-5-5',
      });
    });

    expect(result.current.selectedOrchestratorModelId).toBe(
      'claude-sonnet-5-5',
    );
  });

  it('restoreOrchestratorModelSelection ignores an unknown value or a missing key', () => {
    const { result } = renderHook(() =>
      useOrchestratorModelPicker(makeParams({})),
    );

    act(() => {
      result.current.restoreOrchestratorModelSelection({
        orchestrator_model: 'unknown-model',
      });
    });
    expect(result.current.selectedOrchestratorModelId).toBe('gpt-4o');

    act(() => {
      result.current.restoreOrchestratorModelSelection(undefined);
    });
    expect(result.current.selectedOrchestratorModelId).toBe('gpt-4o');

    act(() => {
      result.current.restoreOrchestratorModelSelection({});
    });
    expect(result.current.selectedOrchestratorModelId).toBe('gpt-4o');
  });

  it('keeps a known pick available while the deployment schema is loading', () => {
    const { result, rerender } = renderHook(
      (params: UseOrchestratorModelPickerParams) =>
        useOrchestratorModelPicker(params),
      {
        initialProps: makeParams({ selectedDeploymentConfiguration: null }),
      },
    );

    act(() => {
      result.current.restoreOrchestratorModelSelection({
        orchestrator_model: 'claude-sonnet-5-5',
      });
    });

    expect(result.current.selectedOrchestratorModelId).toBe(
      'claude-sonnet-5-5',
    );
    expect(result.current.orchestratorModelConfigurationValue).toEqual({
      orchestrator_model: 'claude-sonnet-5-5',
    });

    rerender(makeParams({}));

    expect(result.current.selectedOrchestratorModelId).toBe(
      'claude-sonnet-5-5',
    );
  });

  it('clears a restored pick when the selected deployment settles without a schema', () => {
    const { result, rerender } = renderHook(
      (params: UseOrchestratorModelPickerParams) =>
        useOrchestratorModelPicker(params),
      {
        initialProps: makeParams({
          selectedItemId: 'agent-a',
          isSelectedDeploymentConfigurationSettled: true,
        }),
      },
    );

    act(() => {
      result.current.restoreOrchestratorModelSelection({
        orchestrator_model: 'claude-sonnet-5-5',
      });
    });

    expect(result.current.selectedOrchestratorModelId).toBe(
      'claude-sonnet-5-5',
    );

    rerender(
      makeParams({
        selectedItemId: 'gpt-4o',
        selectedDeploymentConfiguration: null,
        isSelectedDeploymentConfigurationSettled: false,
      }),
    );
    act(() => {
      result.current.restoreOrchestratorModelSelection(
        { orchestrator_model: 'claude-sonnet-5-5' },
        'gpt-4o',
      );
    });
    expect(result.current.orchestratorModelConfigurationValue).toEqual({
      orchestrator_model: 'claude-sonnet-5-5',
    });

    rerender(
      makeParams({
        selectedItemId: 'gpt-4o',
        selectedDeploymentConfiguration: null,
        isSelectedDeploymentConfigurationSettled: true,
      }),
    );

    expect(result.current.selectedOrchestratorModelId).toBeUndefined();
    expect(result.current.orchestratorModelConfigurationValue).toBeUndefined();
  });

  it('uses current schema refs when a restore callback captured before loading runs later', () => {
    const initial = makeParams({ selectedDeploymentConfiguration: null });
    const { result, rerender } = renderHook(
      (params: UseOrchestratorModelPickerParams) =>
        useOrchestratorModelPicker(params),
      { initialProps: initial },
    );
    const restoreSelection = result.current.restoreOrchestratorModelSelection;

    rerender(
      makeParams({
        selectedItemId: 'deploy-2',
        selectedDeploymentConfiguration: {
          properties: {
            orchestrator_model: {
              oneOf: [
                { const: 'gpt-4o', title: 'GPT-4o' },
                { const: 'o3', title: 'o3' },
              ],
              default: 'gpt-4o',
            },
          },
        },
      }),
    );

    act(() => {
      restoreSelection({ orchestrator_model: 'o3' }, 'deploy-2');
    });

    expect(result.current.selectedOrchestratorModelId).toBe('o3');
  });

  it('returns stable orchestratorModelConfigurationValue reference when inputs are unchanged', () => {
    const initial = makeParams({});
    const { result, rerender } = renderHook(
      (props: UseOrchestratorModelPickerParams) =>
        useOrchestratorModelPicker(props),
      { initialProps: initial },
    );
    const first = result.current.orchestratorModelConfigurationValue;

    rerender(initial);

    expect(result.current.orchestratorModelConfigurationValue).toBe(first);
  });

  describe('presetOrchestratorModelSelection', () => {
    const deployment2Configuration = {
      properties: {
        orchestrator_model: {
          oneOf: [
            { const: 'gpt-4o', title: 'GPT-4o' },
            { const: 'o3', title: 'o3' },
          ],
          default: 'o3',
        },
      },
    };

    const deployment3Configuration = {
      properties: {
        orchestrator_model: {
          oneOf: [
            { const: 'gpt-4o', title: 'GPT-4o' },
            { const: 'o3', title: 'o3' },
          ],
          default: 'gpt-4o',
        },
      },
    };

    it('applies the pick immediately when the preset targets the active deployment', () => {
      const { result } = renderHook(() =>
        useOrchestratorModelPicker(makeParams({})),
      );

      act(() => {
        result.current.presetOrchestratorModelSelection(
          'deploy-1',
          'claude-sonnet-5-5',
        );
      });

      expect(result.current.selectedOrchestratorModelId).toBe(
        'claude-sonnet-5-5',
      );
    });

    it('applies the preset once selectedItemId switches to the preset deployment', () => {
      const initial = makeParams({ selectedItemId: 'deploy-1' });
      const { result, rerender } = renderHook(
        (props: UseOrchestratorModelPickerParams) =>
          useOrchestratorModelPicker(props),
        { initialProps: initial },
      );

      act(() => {
        result.current.presetOrchestratorModelSelection('deploy-2', 'o3');
      });
      rerender(
        makeParams({
          selectedItemId: 'deploy-2',
          selectedDeploymentConfiguration: deployment2Configuration,
        }),
      );

      expect(result.current.selectedOrchestratorModelId).toBe('o3');
    });

    it('abandons the preset when selectedItemId switches to a different deployment, falling back to that deployment default', () => {
      const initial = makeParams({ selectedItemId: 'deploy-1' });
      const { result, rerender } = renderHook(
        (props: UseOrchestratorModelPickerParams) =>
          useOrchestratorModelPicker(props),
        { initialProps: initial },
      );

      act(() => {
        result.current.presetOrchestratorModelSelection('deploy-2', 'o3');
      });
      rerender(
        makeParams({
          selectedItemId: 'deploy-3',
          selectedDeploymentConfiguration: deployment3Configuration,
        }),
      );

      expect(result.current.selectedOrchestratorModelId).toBe('gpt-4o');

      act(() => {
        result.current.onOrchestratorModelChange('o3');
      });
      rerender(
        makeParams({
          selectedItemId: 'deploy-3',
          selectedDeploymentConfiguration: deployment3Configuration,
        }),
      );

      expect(result.current.selectedOrchestratorModelId).toBe('o3');
    });

    it('keeps a preset pick available until the schema validates it', () => {
      const initial = makeParams({ selectedItemId: 'deploy-1' });
      const { result, rerender } = renderHook(
        (props: UseOrchestratorModelPickerParams) =>
          useOrchestratorModelPicker(props),
        { initialProps: initial },
      );

      act(() => {
        result.current.presetOrchestratorModelSelection('deploy-2', 'o3');
      });
      rerender(
        makeParams({
          selectedItemId: 'deploy-2',
          selectedDeploymentConfiguration: null,
        }),
      );

      expect(result.current.selectedOrchestratorModelId).toBe('o3');

      rerender(
        makeParams({
          selectedItemId: 'deploy-2',
          selectedDeploymentConfiguration: deployment2Configuration,
        }),
      );

      expect(result.current.selectedOrchestratorModelId).toBe('o3');
    });
  });
});
