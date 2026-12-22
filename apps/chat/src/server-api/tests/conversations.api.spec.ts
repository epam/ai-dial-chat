import { afterEach, describe, expect, it, vi } from 'vitest';
import { conversationsApi } from '../api-client';
import {
  createConversation,
  deleteAllConversations,
  deleteConversations,
  generateConversationTitle,
  getConversation,
  getConversationTitles,
  listConversations,
  saveConversation,
} from '../conversations.api';

describe('getConversationTitles', () => {
  afterEach(() => vi.restoreAllMocks());

  it('forwards exact resource IDs and cancellation through the generated client', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'getConversationTitles')
      .mockResolvedValue({ items: [] });
    const controller = new AbortController();
    const ids = ['conversations/bucket/app%255F__title'];
    await getConversationTitles(ids, controller.signal);
    expect(spy).toHaveBeenCalledWith(
      { conversationTitlesBodyDto: { ids } },
      { signal: controller.signal },
    );
  });
});

describe('createConversation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls conversationsApi with firstMessage and deploymentId', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'createConversation')
      .mockResolvedValue({} as never);

    await createConversation('Hello', 'dep-1');

    expect(spy).toHaveBeenCalledWith({
      createConversationDto: { firstMessage: 'Hello', deploymentId: 'dep-1' },
    });
  });

  it('includes attachments when provided', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'createConversation')
      .mockResolvedValue({} as never);
    const attachments = [{ type: 'application/pdf', title: 'doc.pdf' }];

    await createConversation('Hello', 'dep-1', attachments);

    expect(spy).toHaveBeenCalledWith({
      createConversationDto: {
        firstMessage: 'Hello',
        deploymentId: 'dep-1',
        custom_content: {
          attachments,
        },
      },
    });
  });

  it('omits attachments when array is empty', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'createConversation')
      .mockResolvedValue({} as never);

    await createConversation('Hello', 'dep-1', []);

    expect(spy).toHaveBeenCalledWith({
      createConversationDto: { firstMessage: 'Hello', deploymentId: 'dep-1' },
    });
  });

  it('includes deployment configuration when provided', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'createConversation')
      .mockResolvedValue({} as never);

    await createConversation('Hello', 'dep-1', [], { starter: 0 });

    expect(spy).toHaveBeenCalledWith({
      createConversationDto: {
        firstMessage: 'Hello',
        deploymentId: 'dep-1',
        custom_content: {
          configuration_value: { starter: 0 },
        },
      },
    });
  });

  it('includes form value when provided', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'createConversation')
      .mockResolvedValue({} as never);

    await createConversation('Hello', 'dep-1', [], undefined, { button: 1 });

    expect(spy).toHaveBeenCalledWith({
      createConversationDto: {
        firstMessage: 'Hello',
        deploymentId: 'dep-1',
        custom_content: {
          form_value: { button: 1 },
        },
      },
    });
  });
});

describe('generateConversationTitle', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls conversationsApi with the conversation path', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'generateConversationTitle')
      .mockResolvedValue({ name: 'Generated name' });

    const result = await generateConversationTitle('gpt-4o__Chat__uuid');

    expect(spy).toHaveBeenCalledWith({ path: 'gpt-4o__Chat__uuid' });
    expect(result).toEqual({ name: 'Generated name' });
  });
});

describe('listConversations', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests the complete history by omitting pagination by default', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'listConversations')
      .mockResolvedValue({ items: [] });

    await listConversations();

    expect(spy).toHaveBeenCalledWith({
      limit: undefined,
      nextToken: undefined,
    });
  });

  it('preserves an explicitly provided limit', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'listConversations')
      .mockResolvedValue({ items: [] });

    await listConversations({ limit: 50 });

    expect(spy).toHaveBeenCalledWith({
      limit: 50,
      nextToken: undefined,
    });
  });

  it('passes an AbortSignal through to the generated client when provided', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'listConversations')
      .mockResolvedValue({ items: [] });
    const controller = new AbortController();

    await listConversations({}, controller.signal);

    expect(spy).toHaveBeenCalledWith(
      { limit: undefined, nextToken: undefined },
      { signal: controller.signal },
    );
  });
});

describe('getConversation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls conversationsApi with the conversation path', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'getConversation')
      .mockResolvedValue({} as never);

    await getConversation('bucket/chat.json');

    expect(spy).toHaveBeenCalledWith({ path: 'bucket/chat.json' });
  });

  it('passes an AbortSignal through to the generated client when provided', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'getConversation')
      .mockResolvedValue({} as never);
    const controller = new AbortController();

    await getConversation('bucket/chat.json', controller.signal);

    expect(spy).toHaveBeenCalledWith(
      { path: 'bucket/chat.json' },
      { signal: controller.signal },
    );
  });
});

describe('saveConversation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls conversationsApi with the path and conversation body', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'saveConversation')
      .mockResolvedValue({} as never);
    const conversation = { id: 'bucket/chat.json' } as never;

    await saveConversation('bucket/chat.json', conversation);

    expect(spy).toHaveBeenCalledWith({
      path: 'bucket/chat.json',
      saveConversationBodyDto: { conversation },
    });
  });

  it('sends settlesGenerationId in the body only when it is given', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'saveConversation')
      .mockResolvedValue({} as never);
    const conversation = { id: 'bucket/chat.json' } as never;
    const settlesGenerationId = 'cfeaf733-4ecd-4898-ad3b-d6835c0b5fc8';

    await saveConversation('bucket/chat.json', conversation, undefined, {
      settlesGenerationId,
    });
    await saveConversation('bucket/chat.json', conversation, undefined, {});

    expect(spy).toHaveBeenNthCalledWith(1, {
      path: 'bucket/chat.json',
      saveConversationBodyDto: { conversation, settlesGenerationId },
    });
    expect(spy).toHaveBeenNthCalledWith(2, {
      path: 'bucket/chat.json',
      saveConversationBodyDto: { conversation },
    });
  });

  it('passes an AbortSignal through to the generated client when provided', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'saveConversation')
      .mockResolvedValue({} as never);
    const controller = new AbortController();
    const conversation = { id: 'bucket/chat.json' } as never;

    await saveConversation('bucket/chat.json', conversation, controller.signal);

    expect(spy).toHaveBeenCalledWith(
      {
        path: 'bucket/chat.json',
        saveConversationBodyDto: { conversation },
      },
      { signal: controller.signal },
    );
  });
});

describe('nested stage metadata over the generated client', () => {
  const stages = [
    { index: 0, name: 'Plan', status: 'completed' },
    { index: 1, parent_stage_index: 0, name: 'Search', status: 'completed' },
  ];
  const conversation = {
    id: 'test-bucket/nested.json',
    folderId: 'test-bucket',
    name: 'Nested stages',
    messages: [
      {
        role: 'assistant',
        content: 'Result',
        timestamp: '2026-09-30T10:00:00.000Z',
        custom_content: { stages },
      },
    ],
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends and receives parent_stage_index unchanged on save and get', async () => {
    const fetchMock = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify(conversation), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);

    const saved = await saveConversation(
      'test-bucket/nested.json',
      conversation as never,
    );
    const fetched = await getConversation('test-bucket/nested.json');

    const saveInit = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'PUT',
    )?.[1];
    expect(
      JSON.parse(saveInit?.body as string).conversation.messages[0]
        .custom_content.stages,
    ).toEqual(stages);
    for (const response of [saved, fetched]) {
      expect(
        (response as unknown as typeof conversation).messages[0].custom_content
          .stages,
      ).toEqual(stages);
    }
  });
});

describe('deleteAllConversations', () => {
  afterEach(() => vi.restoreAllMocks());

  it('always sends confirm: true', async () => {
    const spy = vi
      .spyOn(conversationsApi, 'deleteAllConversations')
      .mockResolvedValue({} as never);

    await deleteAllConversations();

    expect(spy).toHaveBeenCalledWith({
      deleteAllConversationsBodyDto: { confirm: true },
    });
  });
});

describe('deleteConversations', () => {
  afterEach(() => vi.restoreAllMocks());

  it('forwards the ids and returns the generated result unchanged', async () => {
    const result = { requested: 2, deleted: 2, alreadyAbsent: 0, failed: [] };
    const spy = vi
      .spyOn(conversationsApi, 'deleteConversations')
      .mockResolvedValue(result);
    const ids = ['conversations/b/id-1', 'conversations/b/id-2'];

    await expect(deleteConversations(ids)).resolves.toBe(result);

    expect(spy).toHaveBeenCalledWith({ deleteConversationsBodyDto: { ids } });
  });
});
