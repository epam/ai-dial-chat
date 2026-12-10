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

const boolProp = { type: 'boolean', default: false };

describe('useToolsMenu', () => {
  it('returns empty toolsMenuItems when selectedDeploymentConfiguration is null', () => {
    const { result } = renderHook(() =>
      useToolsMenu(makeParams({ selectedDeploymentConfiguration: null })),
    );

    expect(result.current.toolsMenuItems).toHaveLength(0);
    expect(result.current.toolConfigurationValue).toEqual({});
  });

  it('returns empty toolsMenuItems when the schema has no properties', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({ selectedDeploymentConfiguration: { type: 'object' } }),
      ),
    );

    expect(result.current.toolsMenuItems).toHaveLength(0);
    expect(result.current.toolConfigurationValue).toEqual({});
  });

  it('skips properties that are not boolean-typed', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          selectedDeploymentConfiguration: {
            properties: {
              deep_research: { type: 'string', default: 'off' },
              temperature: { type: 'number', default: 1 },
            },
          },
        }),
      ),
    );

    expect(result.current.toolsMenuItems).toHaveLength(0);
  });

  it('returns one item per boolean property, in schema order', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          selectedDeploymentConfiguration: {
            properties: {
              deep_research: { type: 'boolean', default: false },
              system_prompt: { type: 'string' },
              web_search: { type: 'boolean', default: false },
            },
          },
        }),
      ),
    );

    expect(result.current.toolsMenuItems.map((item) => item.id)).toEqual([
      'deep_research',
      'web_search',
    ]);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('infers boolean type when type is absent but default is boolean', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          selectedDeploymentConfiguration: {
            properties: { deep_research: { default: false } },
          },
        }),
      ),
    );

    expect(result.current.toolsMenuItems).toHaveLength(1);
  });

  it('uses schema title as label when available', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          selectedDeploymentConfiguration: {
            properties: {
              deep_research: {
                type: 'boolean',
                default: false,
                title: 'Deep Research',
              },
            },
          },
        }),
      ),
    );

    expect(result.current.toolsMenuItems[0].label).toBe('Deep Research');
  });

  it('humanizes the property key when the schema has no title', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          selectedDeploymentConfiguration: {
            properties: { deep_research: boolProp, 'web-search': boolProp },
          },
        }),
      ),
    );

    expect(result.current.toolsMenuItems.map((item) => item.label)).toEqual([
      'Deep research',
      'Web search',
    ]);
  });

  it('initialises isSelected from the schema default when default is true', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          selectedDeploymentConfiguration: {
            properties: { deep_research: { type: 'boolean', default: true } },
          },
        }),
      ),
    );

    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('onToolToggle flips only the tool it is called with', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          selectedDeploymentConfiguration: {
            properties: { deep_research: boolProp, web_search: boolProp },
          },
        }),
      ),
    );

    act(() => {
      result.current.onToolToggle('deep_research');
    });

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
      web_search: false,
    });
  });

  it('onToolToggle ignores unknown ids', () => {
    const { result } = renderHook(() => useToolsMenu(makeParams({})));

    act(() => {
      result.current.onToolToggle('unknown_id');
    });

    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });

  it('resets toggle state when selectedItemId changes', () => {
    const initial = makeParams({
      selectedDeploymentConfiguration: {
        properties: { deep_research: boolProp },
      },
    });
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: initial },
    );

    act(() => {
      result.current.onToolToggle('deep_research');
    });
    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);

    rerender(makeParams({ selectedItemId: 'deploy-2' }));

    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
  });

  it('does not reset toggles when the same deployment configuration is refetched', () => {
    const initial = makeParams({
      selectedDeploymentConfiguration: {
        properties: { deep_research: boolProp },
      },
    });
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: initial },
    );

    act(() => {
      result.current.onToolToggle('deep_research');
    });
    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);

    /* Same deployment, fresh schema object with identical defaults. */
    rerender(
      makeParams({
        selectedDeploymentConfiguration: {
          properties: { deep_research: { ...boolProp } },
        },
      }),
    );

    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('resets a restored toggle to the new deployment defaults on selectedItemId change', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: makeParams({}) },
    );

    /* Restore bound to deploy-1 (the current deployment). */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-1',
      );
    });
    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);

    /* Switch to a deployment whose schema defaults the tool to false. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-2',
        selectedDeploymentConfiguration: {
          properties: { deep_research: { type: 'boolean', default: false } },
        },
      }),
    );

    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });

  it('does not leak a previous deployment restore values into a new deployment restore', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: {
            properties: {
              deep_research: { type: 'boolean', default: false },
              web_search: { type: 'boolean', default: false },
            },
          },
        }),
      },
    );

    /* Conversation A ran on X and restored deep_research; conversation C on Y restores web_search. */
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
        selectedDeploymentConfiguration: {
          properties: {
            deep_research: { type: 'boolean', default: false },
            web_search: { type: 'boolean', default: false },
          },
        },
      }),
    );

    /* Y declares deep_research but C's configuration_value lacks it — Y's default must win. */
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: true,
    });
  });

  it('does not apply a restore bound to another deployment when the schema arrives', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-A',
          selectedDeploymentConfiguration: null,
        }),
      },
    );

    /* Conversation ran on deploy-B; user selected deploy-A, then reloaded. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-B',
      );
    });

    /* Schema of the actually selected deployment A arrives (default false). */
    rerender(
      makeParams({
        selectedItemId: 'deploy-A',
        selectedDeploymentConfiguration: {
          properties: { deep_research: { type: 'boolean', default: false } },
        },
      }),
    );

    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });

  it('keeps a restore bound to the new deployment when selectedItemId and restore land in the same update', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-1',
          selectedDeploymentConfiguration: null,
        }),
      },
    );

    /* Conversation load: deployment switch + restore in one batched update. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-2',
        selectedDeploymentConfiguration: null,
      }),
    );
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-2',
      );
    });

    /* The new deployment's schema arrives afterwards. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-2',
        selectedDeploymentConfiguration: {
          properties: { deep_research: { type: 'boolean', default: false } },
        },
      }),
    );

    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('keeps a manual toggle off when the schema leaves and returns for the same deployment', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: makeParams({}) },
    );

    act(() => {
      result.current.restoreToolConfiguration({ deep_research: true });
    });
    act(() => {
      result.current.onToolToggle('deep_research');
    });
    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);

    /* Schema goes null and comes back: the tool-id set changes twice. */
    rerender(makeParams({ selectedDeploymentConfiguration: null }));
    rerender(makeParams({}));

    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
  });

  it('re-seeds defaults when the new deployment schema arrives after a model switch', () => {
    const schemaX = {
      properties: { deep_research: { type: 'boolean', default: true } },
    };
    const schemaY = {
      properties: { deep_research: { type: 'boolean', default: false } },
    };
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX,
        }),
      },
    );
    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);

    /* DeploymentsContext keeps the old schema until the new fetch resolves. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaX,
      }),
    );
    /* The new deployment's schema arrives — same tool ids, different default. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY,
      }),
    );

    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });

  it('does not reset a restored toggle when the configuration arrives after the restore', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedDeploymentConfiguration: null,
        }),
      },
    );

    /* Conversation load restores the toggle before the schema is fetched. */
    act(() => {
      result.current.restoreToolConfiguration({ deep_research: true });
    });

    rerender(
      makeParams({
        selectedDeploymentConfiguration: {
          properties: { deep_research: boolProp },
        },
      }),
    );

    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);
  });

  it('returns stable toolsMenuItems reference when nothing changes', () => {
    const initial = makeParams({});
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: initial },
    );
    const first = result.current.toolsMenuItems;

    rerender(initial);

    expect(result.current.toolsMenuItems).toBe(first);
  });

  it('returns stable onToolToggle reference when nothing changes', () => {
    const initial = makeParams({});
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: initial },
    );
    const first = result.current.onToolToggle;

    rerender(initial);

    expect(result.current.onToolToggle).toBe(first);
  });

  it('restoreToolConfiguration sets isSelected from a persisted configuration value', () => {
    const { result } = renderHook(() => useToolsMenu(makeParams({})));

    act(() => {
      result.current.restoreToolConfiguration({ deep_research: true });
    });

    expect(result.current.toolsMenuItems[0].isSelected).toBe(true);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('restoreToolConfiguration ignores unknown ids, non-boolean and missing values', () => {
    const { result } = renderHook(() => useToolsMenu(makeParams({})));

    act(() => {
      result.current.restoreToolConfiguration({
        other_tool: true,
        deep_research: 'yes',
      });
    });
    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });

    act(() => {
      result.current.restoreToolConfiguration(undefined);
    });
    expect(result.current.toolsMenuItems[0].isSelected).toBe(false);
  });

  it('derives toggles only from the deployment configuration schema', () => {
    const { result } = renderHook(() => useToolsMenu(makeParams({})));

    expect(result.current.toolsMenuItems.map((item) => item.id)).toEqual([
      'deep_research',
    ]);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });
  });
});
