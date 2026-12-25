import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { type UseToolsMenuParams, useToolsMenu } from '../useToolsMenu';

const makeParams = (
  overrides: Partial<UseToolsMenuParams>,
): UseToolsMenuParams => ({
  selectedItemId: 'deploy-1',
  selectedDeploymentConfiguration: {
    properties: { deep_research: { type: 'boolean', default: false } },
  },
  toolIcon: null,
  ...overrides,
});

const schemaX = (def = false) => ({
  properties: { deep_research: { type: 'boolean', default: def } },
});
const schemaY = (def = false) => ({
  properties: { deep_research: { type: 'boolean', default: def } },
});
const schemaYLong = {
  properties: {
    deep_research: { type: 'boolean', default: false },
    web_search: { type: 'boolean', default: false },
  },
};
const schemaW = {
  properties: { web_search: { type: 'boolean', default: false } },
};

describe('regression: every review-round bug must stay fixed', () => {
  it('R1 (round 1): deployment change resets toggles to the new schema defaults', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX(),
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: null,
      }),
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY(),
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });

  it('R2 (round 1b): restore batched with the selection change survives it', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-A',
          selectedDeploymentConfiguration: schemaX(),
        }),
      },
    );
    /* Loader: restore for B while hook still renders A, then switch. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-B',
      );
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-B',
        selectedDeploymentConfiguration: null,
      }),
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-B',
        selectedDeploymentConfiguration: schemaY(),
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('R3 (round 2 BLOCKER): switch keeps old defaults — (Y, schemaX) then (Y, schemaY) reseeds', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX(true),
        }),
      },
    );
    /* Host contract violation probe: old schema still present in the switch commit. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaX(true),
      }),
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY(false),
      }),
    );
    /*
     * With the context contract (null on switch) this is unreachable; with a
     * bad host the derived hook still reseeds because defaults come from the
     * current schema object.
     */
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });

  it('R4 (round 2 MINOR): restore for another deployment does not inherit previous restore values', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: null,
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    act(() => {
      result.current.restoreToolConfiguration({ web_search: true }, 'deploy-Y');
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaYLong,
      }),
    );
    /* Only Y's restore applies; X's deep_research must not ride along. */
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: true,
    });
  });

  it('R5 (round 3 MAJOR): restore while old schema loaded is not lost when new schema arrives', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX(),
        }),
      },
    );
    /* Pick Y, open a Y conversation before Y's schema loads (context nulls it). */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: null,
      }),
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaYLong,
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
      web_search: false,
    });
  });

  it('R6 (round 4 MAJOR): shared tool id, restore bound to Y survives (Y,schemaX)->(Y,null)->(Y,schemaY)', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX(),
        }),
      },
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaX(),
      }),
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: null,
      }),
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY(),
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('R7 (round 5 BLOCKER): stale closure — mount X, switch to W with tools, restore for X before rerender', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX(),
        }),
      },
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-W',
        selectedDeploymentConfiguration: schemaW,
      }),
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: null,
      }),
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: schemaX(),
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('R8 (B2): chat B without configuration_value resets to defaults (schema loaded)', () => {
    const { result } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaYLong,
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    act(() => {
      result.current.restoreToolConfiguration(undefined, 'deploy-X');
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('R8b (B2): chat B without configuration_value resets to defaults while the schema is still loading', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: null,
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    act(() => {
      result.current.restoreToolConfiguration(undefined, 'deploy-X');
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: schemaYLong,
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('R9 (J): schema in same commit as id change — restore applied once, not re-applied over manual toggle on refetch', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX(),
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY(),
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
    act(() => {
      result.current.onToolToggle('deep_research');
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaYLong,
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('R10 (K): pending restore for another deployment does not leak into current on refetch', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX(),
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: schemaYLong,
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('R11: manual toggle survives schema null->return and same-id refetch', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: makeParams({}) },
    );
    act(() => {
      result.current.onToolToggle('deep_research');
    });
    rerender(makeParams({ selectedDeploymentConfiguration: null }));
    rerender(makeParams({}));
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
    rerender(
      makeParams({
        selectedDeploymentConfiguration: {
          properties: { deep_research: { type: 'boolean', default: false } },
        },
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('R13: manual switch away and back resets to defaults (old restore does not resurface)', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-Y',
          selectedDeploymentConfiguration: schemaY(),
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: schemaX(),
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY(),
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });

  it('R12: live sync merges without resetting other toggles; load restore replaces', () => {
    const { result } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaYLong,
        }),
      },
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    act(() => {
      result.current.restoreToolConfiguration({ web_search: true });
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
      web_search: true,
    });
    /* A new chat load replaces everything. */
    act(() => {
      result.current.restoreToolConfiguration({ web_search: true }, 'deploy-X');
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: true,
    });
  });
});
