import * as chatHooksModule from '@epam/ai-dial-chat-hooks';
import type {
  Conversation,
  DeploymentConfigurationSchema,
  Message,
} from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useCustomFieldsToolSync } from '../useCustomFieldsToolSync';

vi.mock('@epam/ai-dial-chat-hooks', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-hooks')>();
  return {
    ...actual,
    getCustomFieldsToolSyncKey: vi.fn(),
    getLatestToolConfiguration: vi.fn(),
  };
});

const mockGetSyncKey = vi.mocked(chatHooksModule.getCustomFieldsToolSyncKey);
const mockGetLatest = vi.mocked(chatHooksModule.getLatestToolConfiguration);

const ID = 'conversations/b/a';
const MESSAGES = [{ role: 'assistant', content: 'x' }] as Message[];
const CONVERSATION = { id: ID, messages: MESSAGES } as Conversation;
const DEPLOYMENT_SCHEMA = {
  type: 'object',
  properties: { deep_research: { type: 'boolean', default: false } },
} as DeploymentConfigurationSchema;

interface HookProps {
  conversationId?: string;
  conversation?: Conversation | null;
  toolIds?: string[];
}

const restoreToolConfiguration = vi.fn();

const renderSync = (initialProps: HookProps = {}) =>
  renderHook(
    (props: HookProps) =>
      useCustomFieldsToolSync({
        conversationId: props.conversationId ?? ID,
        conversation:
          'conversation' in props ? (props.conversation ?? null) : CONVERSATION,
        toolIds: props.toolIds ?? ['deep_research'],
        deploymentConfiguration: DEPLOYMENT_SCHEMA,
        restoreToolConfiguration,
      }),
    { initialProps },
  );

describe('useCustomFieldsToolSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetLatest.mockReturnValue({ deep_research: true });
    mockGetSyncKey.mockReturnValue(undefined);
  });

  it('restores the saved tool configuration once per conversation id, bound to the conversation deployment', () => {
    const { result } = renderSync();

    act(() => result.current(ID, MESSAGES, 'applications/bucket/app__1.0.0'));
    act(() => result.current(ID, MESSAGES, 'applications/bucket/app__1.0.0'));

    expect(restoreToolConfiguration).toHaveBeenCalledOnce();
    expect(restoreToolConfiguration).toHaveBeenCalledWith(
      { deep_research: true },
      'applications/bucket/app__1.0.0',
    );
  });

  it('does not apply a custom_fields.configuration value before the restore of the open id', () => {
    mockGetSyncKey.mockReturnValue({
      key: 'k1',
      values: { deep_research: false },
    });

    renderSync();

    expect(restoreToolConfiguration).not.toHaveBeenCalled();
  });

  it('applies a new custom_fields.configuration value once, and not the value it restored with', () => {
    mockGetSyncKey.mockReturnValue({
      key: 'k1',
      values: { deep_research: false },
    });
    const { result, rerender } = renderSync();
    act(() => result.current(ID, MESSAGES, null));
    restoreToolConfiguration.mockClear();

    rerender({ conversation: { ...CONVERSATION } });
    expect(restoreToolConfiguration).not.toHaveBeenCalled();

    mockGetSyncKey.mockReturnValue({
      key: 'k2',
      values: { deep_research: true },
    });
    rerender({ conversation: { ...CONVERSATION } });
    rerender({ conversation: { ...CONVERSATION } });

    expect(restoreToolConfiguration).toHaveBeenCalledOnce();
    expect(restoreToolConfiguration).toHaveBeenCalledWith({
      deep_research: true,
    });
  });

  it('applies the pending value when the tool ids arrive after the load', () => {
    const { result, rerender } = renderSync({ toolIds: [] });
    act(() => result.current(ID, MESSAGES, null));
    restoreToolConfiguration.mockClear();
    mockGetSyncKey.mockImplementation((_id, _messages, toolIds) =>
      toolIds.length
        ? { key: 'k1', values: { deep_research: false } }
        : undefined,
    );

    rerender({ toolIds: ['deep_research'] });

    expect(restoreToolConfiguration).toHaveBeenCalledWith({
      deep_research: false,
    });
  });

  it('keeps the restore step stable while restoreToolConfiguration is', () => {
    const { result, rerender } = renderSync();
    const restore = result.current;

    rerender({ toolIds: ['other'] });

    expect(result.current).toBe(restore);
  });
});
