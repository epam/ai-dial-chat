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

  it('appends boolean properties of messageConfigurationSchema that the deployment schema does not declare', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          messageConfigurationSchema: {
            properties: {
              deep_research: { type: 'boolean', default: true },
              web_search: {
                type: 'boolean',
                default: true,
                title: 'Web Search',
              },
              mode: { type: 'string', default: 'fast' },
            },
          },
        }),
      ),
    );

    expect(result.current.toolsMenuItems.map((item) => item.id)).toEqual([
      'deep_research',
      'web_search',
    ]);
    /* The deployment schema declares deep_research, so its default wins; the
     * message-only web_search is seeded from the message schema default. */
    expect(result.current.toolsMenuItems[0].label).toBe('Deep research');
    expect(result.current.toolsMenuItems[1].label).toBe('Web Search');
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      web_search: true,
    });
  });

  it('keeps existing selections when a message tool appears and disappears', () => {
    const withMessageSchema = makeParams({
      messageConfigurationSchema: {
        properties: { extra_tool: { type: 'boolean', default: false } },
      },
    });
    const { result, rerender } = renderHook(
      (props: UseToolsMenuParams) => useToolsMenu(props),
      { initialProps: makeParams({}) },
    );

    act(() => {
      result.current.onToolToggle('deep_research');
    });
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });

    /* The message schema adds extra_tool mid-conversation. */
    rerender(withMessageSchema);
    expect(result.current.toolsMenuItems.map((item) => item.id)).toEqual([
      'deep_research',
      'extra_tool',
    ]);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
      extra_tool: false,
    });

    /* The message schema goes away (user sent a new message): the extra
     * toggle disappears, the user's deep_research toggle survives. */
    rerender(makeParams({}));
    expect(result.current.toolsMenuItems.map((item) => item.id)).toEqual([
      'deep_research',
    ]);
    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: true,
    });
  });

  it('lets onToolToggle flip a message-only tool', () => {
    const { result } = renderHook(() =>
      useToolsMenu(
        makeParams({
          messageConfigurationSchema: {
            properties: { extra_tool: { type: 'boolean', default: false } },
          },
        }),
      ),
    );

    act(() => {
      result.current.onToolToggle('extra_tool');
    });

    expect(result.current.toolConfigurationValue).toEqual({
      deep_research: false,
      extra_tool: true,
    });
  });
});
