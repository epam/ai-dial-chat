import { Configuration, ConversationsApi } from '@epam/ai-dial-chat-api-client';
import { describe, expect, it, vi } from 'vitest';
import { createBudgetHeaderMiddleware } from '../create-budget-header-middleware';

let budget: string | null = null;

const makeConfig = () =>
  new Configuration({
    basePath: '',
    credentials: 'include',
    middleware: [createBudgetHeaderMiddleware({ getBudget: () => budget })],
  });

const sendRequest = async (): Promise<Headers> => {
  const fetchSpy = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response('{}', { status: 200 }));
  global.fetch = fetchSpy;
  try {
    await new ConversationsApi(makeConfig()).createConversation({
      createConversationDto: { firstMessage: 'hi', deploymentId: 'dep' },
    });
  } catch {
    /* the response shape does not matter here */
  }
  return new Headers(fetchSpy.mock.calls[0]?.[1]?.headers);
};

describe('createBudgetHeaderMiddleware', () => {
  it('attaches X-DIAL-BUDGET when a package is picked', async () => {
    budget = 'PRJ/team-a';

    expect((await sendRequest()).get('X-DIAL-BUDGET')).toBe('PRJ/team-a');
  });

  it('adds no header when nothing is picked', async () => {
    budget = null;

    expect((await sendRequest()).has('X-DIAL-BUDGET')).toBe(false);
  });

  it('reads the pick on every request', async () => {
    budget = 'PRJ/team-a';
    await sendRequest();
    budget = 'ORG/personal';

    expect((await sendRequest()).get('X-DIAL-BUDGET')).toBe('ORG/personal');
  });

  it('keeps the other headers of the request', async () => {
    budget = 'PRJ/team-a';

    expect((await sendRequest()).get('Content-Type')).toBe('application/json');
  });
});
