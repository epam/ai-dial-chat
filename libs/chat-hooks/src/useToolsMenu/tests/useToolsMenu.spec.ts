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

    /* Conversation A ran on X and restored deep_research. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });

    /*
     * Switch to Y (schema still X's — the context hides it during render, so null here);
     * the deployment change clears the pending restore. Conversation C on Y restores web_search.
     */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: null,
      }),
    );
    act(() => {
      result.current.restoreToolConfiguration({ web_search: true }, 'deploy-Y');
    });

    /* Y's schema arrives. */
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

  it('drops a pending restore when the deployment changes before the schema arrives', () => {
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-A',
          selectedDeploymentConfiguration: null,
        }),
      },
    );

    /* Restore lands while no schema is loaded. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-A',
      );
    });

    /* User switches to deploy-B before A's schema arrives — the pending restore is dropped. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-B',
        selectedDeploymentConfiguration: null,
      }),
    );
    rerender(
      makeParams({
        selectedItemId: 'deploy-B',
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

  it('keeps a restore made in the same commit as a deployment switch when the new schema arrives (shared tool id)', () => {
    const schemaX = {
      properties: { deep_research: { type: 'boolean', default: false } },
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

    /*
     * Real tree order: the context hides the old schema during render on a
     * selection change, so children see (Y, null) in the same commit; the
     * loader's restore lands in the same act().
     */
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

    /* Y's schema arrives with the same tool id. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY,
      }),
    );

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('keeps a restore made while the new deployment schema is still loading when it arrives', () => {
    const schemaX = {
      properties: { deep_research: { type: 'boolean', default: false } },
    };
    const schemaY = {
      properties: {
        deep_research: { type: 'boolean', default: false },
        web_search: { type: 'boolean', default: false },
      },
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

    /* Pick Y in the selector; DeploymentsContext nulls the schema until Y's fetch resolves. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: null,
      }),
    );
    /* A Y conversation loads and restores deep_research: true while no schema is loaded. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });

    /* Y's schema arrives with a different tool set. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY,
      }),
    );

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
      web_search: false,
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

    /*
     * Schema goes null and comes back: the restore was already applied (schema
     * was loaded at restore time) and is not buffered, so the manual toggle
     * survives the refetch.
     */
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

    /* DeploymentsContext nulls the schema on selection change until the new fetch resolves. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: null,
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

  it('applies a load restore targeting the initial selectedItemId after switching away to a deployment with tools', () => {
    const schemaX = {
      properties: { deep_research: { type: 'boolean', default: false } },
    };
    const schemaW = {
      properties: { web_search: { type: 'boolean', default: false } },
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

    /*
     * Open a conversation on W: the page is not remounted, the hook keeps
     * its first-render closure; W's schema (with tools) is loaded.
     */
    rerender(
      makeParams({
        selectedItemId: 'deploy-W',
        selectedDeploymentConfiguration: schemaW,
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      web_search: false,
    });

    /*
     * Then open a conversation on X saved with deep_research: true. The
     * loader calls restoreSelectedItemId + restoreToolConfiguration in one
     * synchronous block, before React re-renders — so at restore time the
     * hook still has W's props and the mount-time closure (selectedItemId
     * === 'deploy-X'). Call the restore before the rerender to mirror that.
     */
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

    /* X's schema arrives. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: schemaX,
      }),
    );

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('consumes a pending restore when the schema arrives in the same commit as the id change (no re-apply on later refetch)', () => {
    const schemaX = {
      properties: { deep_research: { type: 'boolean', default: false } },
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

    /* Loader-style: restore for Y while the hook still renders X. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });
    /*
     * Host delivers Y's schema in the same commit as the switch (no null
     * intermediate) and with the same tool ids.
     */
    rerender(
      makeParams({
        selectedItemId: 'deploy-Y',
        selectedDeploymentConfiguration: schemaY,
      }),
    );
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });

    /* User flips the toggle off. */
    act(() => {
      result.current.onToolToggle('deep_research');
    });

    /*
     * Refetch with an extra tool id: the consumed restore must not be
     * re-applied over the manual toggle.
     */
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

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('does not leak a pending restore for another deployment into the current deployment on refetch', () => {
    const schemaX = {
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

    /* Restore targeting Y while X is selected: buffered, not applied. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-Y',
      );
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
    });

    /* X's schema refetches with an extra tool id while still on X. */
    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: {
          properties: {
            deep_research: { type: 'boolean', default: false },
            web_search: { type: 'boolean', default: false },
          },
        },
      }),
    );

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('a load restore with undefined resets to schema defaults (chat without a saved configuration)', () => {
    const schemaX = {
      properties: {
        deep_research: { type: 'boolean', default: false },
        web_search: { type: 'boolean', default: false },
      },
    };
    const { result } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX,
        }),
      },
    );

    /* Chat A on X saved deep_research: true. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
      web_search: false,
    });

    /*
     * Chat B on the same X has no configuration_value: the load restore
     * replaces state with defaults instead of keeping A's toggles.
     */
    act(() => {
      result.current.restoreToolConfiguration(undefined, 'deploy-X');
    });

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('a load restore with undefined replaces the pending buffer while the schema is still loading', () => {
    const schemaX = {
      properties: {
        deep_research: { type: 'boolean', default: false },
        web_search: { type: 'boolean', default: false },
      },
    };
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: null,
        }),
      },
    );

    /* Chat A restore buffered while the schema loads. */
    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    /*
     * Chat B (no saved configuration) loads on the same deployment before
     * the schema arrives: must replace the buffer with an empty restore.
     */
    act(() => {
      result.current.restoreToolConfiguration(undefined, 'deploy-X');
    });

    rerender(
      makeParams({
        selectedItemId: 'deploy-X',
        selectedDeploymentConfiguration: schemaX,
      }),
    );

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: false,
    });
  });

  it('a live sync without forDeployment merges and does not reset other toggles', () => {
    const schemaX = {
      properties: {
        deep_research: { type: 'boolean', default: false },
        web_search: { type: 'boolean', default: false },
      },
    };
    const { result } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      {
        initialProps: makeParams({
          selectedItemId: 'deploy-X',
          selectedDeploymentConfiguration: schemaX,
        }),
      },
    );

    act(() => {
      result.current.restoreToolConfiguration(
        { deep_research: true },
        'deploy-X',
      );
    });
    /* App sends a new value for web_search mid-conversation: merge only. */
    act(() => {
      result.current.restoreToolConfiguration({ web_search: true });
    });

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
      web_search: true,
    });
  });
});
