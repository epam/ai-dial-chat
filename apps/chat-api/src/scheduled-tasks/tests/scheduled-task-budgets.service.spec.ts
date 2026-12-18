import { BadRequestException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createScheduledTasksService,
  makeCacheManager,
  makeConfigService,
  makeDialClient,
  makeExternalServices,
  makeSchedulerConsent,
  makeUserBudgets,
  makeUserConfig,
} from './scheduled-tasks.fixtures';

const HELD = ['PRJ/team-a', 'PRJ/team-b', 'PRJ/research', 'ORG/personal'];
const BUCKET = 'bucket';
const SIGNED_OUT = makeExternalServices({
  authenticationType: 'DIAL_NATIVE',
  appLevelAuthStatus: 'SIGNED_OUT',
});

interface SentBody {
  properties: { extra_headers: Record<string, string>; [key: string]: unknown };
  metadata: Record<string, string>;
  [key: string]: unknown;
}

interface FakeSchedule {
  id: string;
  trigger?: Record<string, unknown>;
  nextRunTime?: string | null;
  isDeleted?: boolean;
  headers?: Record<string, string>;
  mark?: string;
  runs?: Record<string, unknown>[];
  getStatus?: number;
  putStatus?: number;
  pauseStatus?: number;
  properties?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  description?: string;
}

const ACTIVE = '2027-01-01T09:00:00.000Z';
const CRON = { cron: { fields: { minute: '0' } } };
const DATE = { date: '2027-06-01T09:00:00.000Z' };

const follower = (
  id: string,
  budget?: string,
  overrides: Partial<FakeSchedule> = {},
): FakeSchedule => ({
  id,
  trigger: CRON,
  nextRunTime: ACTIVE,
  headers: budget ? { 'X-DIAL-BUDGET': budget } : {},
  mark: 'default',
  ...overrides,
});

const explicit = (
  id: string,
  budget: string,
  overrides: Partial<FakeSchedule> = {},
): FakeSchedule => ({
  id,
  trigger: CRON,
  nextRunTime: ACTIVE,
  headers: { 'X-DIAL-BUDGET': budget },
  mark: 'explicit',
  ...overrides,
});

const fired = (id: string): FakeSchedule => ({
  id,
  trigger: DATE,
  nextRunTime: null,
  mark: 'default',
  runs: [
    {
      id: 'run_1',
      status: 'success',
      start_time: '2026-01-01T09:00:00Z',
      end_time: '2026-01-01T09:00:05Z',
    },
  ],
});

const detailOf = (schedule: FakeSchedule) => ({
  id: schedule.id,
  display_name: `Task ${schedule.id}`,
  service_id: 'my-oauth-service',
  ...(schedule.description ? { description: schedule.description } : {}),
  trigger: schedule.trigger ?? CRON,
  timezone: 'Europe/Berlin',
  next_run_time: schedule.nextRunTime ?? null,
  is_deleted: schedule.isDeleted ?? false,
  metadata: {
    ...(schedule.mark ? { dial_chat_budget: schedule.mark } : {}),
    ...schedule.metadata,
  },
  properties: {
    target_type: 'chat_completion',
    api_version: '2024-10-21',
    create_conversation: true,
    retry: { attempts: 3 },
    timeout: 30,
    extra_headers: schedule.headers ?? {},
    payload: { stream: true, messages: [], model: 'model' },
    ...schedule.properties,
  },
});

const listItemOf = (schedule: FakeSchedule) => ({
  id: schedule.id,
  display_name: `Task ${schedule.id}`,
  trigger_type: schedule.trigger?.date ? 'date' : 'cron',
  next_run_time: schedule.nextRunTime ?? null,
  is_deleted: schedule.isDeleted ?? false,
});

const respond = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  json: () => Promise.resolve(body),
});

/** In-memory DIAL Scheduler behind `fetchCore`, recording every call. */
const makeScheduler = (schedules: FakeSchedule[]) => {
  interface RecordedCall {
    method: string;
    path: string;
    body?: SentBody;
  }

  const calls: RecordedCall[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const fetchCore = vi.fn(async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    const [pathAndQuery] = [url.split('/schedules/')[1] ?? ''];
    const [path, query = ''] = pathAndQuery.split('?');
    const body = init.body
      ? (JSON.parse(init.body as string) as SentBody)
      : undefined;
    calls.push({ method, path: path || '(list)', body });
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (path === '') {
        const params = new URLSearchParams(query);
        const offset = Number(params.get('offset') ?? 0);
        const limit = Number(params.get('limit') ?? 20);
        return respond({
          count: schedules.length,
          results: schedules.slice(offset, offset + limit).map(listItemOf),
        });
      }
      const [id, action] = path.split('/');
      const schedule = schedules.find((entry) => entry.id === id);
      if (!schedule) return respond({}, 404);
      if (action === 'runs') return respond({ results: schedule.runs ?? [] });
      if (action === 'pause') {
        if (schedule.pauseStatus) return respond({}, schedule.pauseStatus);
        schedule.nextRunTime = null;
        return respond({});
      }
      if (method === 'PUT') {
        if (schedule.putStatus) return respond({}, schedule.putStatus);
        const sent = body as SentBody;
        schedule.headers = sent.properties.extra_headers;
        schedule.mark = sent.metadata.dial_chat_budget;
        schedule.nextRunTime = ACTIVE;
        return respond(detailOf(schedule));
      }
      if (schedule.getStatus) return respond({}, schedule.getStatus);
      return respond(detailOf(schedule));
    } finally {
      inFlight -= 1;
    }
  });
  return {
    fetchCore,
    calls,
    maxInFlight: () => maxInFlight,
    callsOf: (method: string) => calls.filter((call) => call.method === method),
  };
};

const setup = ({
  schedules = [] as FakeSchedule[],
  held = HELD,
  coreDefault = 'ORG/personal' as string | null,
  storedDefault = null as string | null,
  isPending = false,
  externalServices,
}: {
  schedules?: FakeSchedule[];
  held?: string[];
  coreDefault?: string | null;
  storedDefault?: string | null;
  isPending?: boolean;
  externalServices?: ReturnType<typeof makeExternalServices>;
} = {}) => {
  const scheduler = makeScheduler(schedules);
  const userConfig = makeUserConfig(storedDefault, isPending);
  const cacheManager = makeCacheManager();
  const service = createScheduledTasksService(
    makeDialClient(scheduler.fetchCore),
    makeConfigService('scheduler-app') as never,
    cacheManager as never,
    { resolveDeploymentItem: vi.fn() } as never,
    makeSchedulerConsent(externalServices) as never,
    makeUserBudgets(held, coreDefault),
    userConfig,
  );
  return { service, scheduler, userConfig, cacheManager, schedules };
};

const putOf = (scheduler: ReturnType<typeof makeScheduler>, id: string) =>
  scheduler.callsOf('PUT').find((call) => call.path === id)?.body;

const sentBodyOf = (
  scheduler: ReturnType<typeof makeScheduler>,
  id: string,
): SentBody => {
  const sent = putOf(scheduler, id);
  if (!sent) throw new Error(`No PUT was sent for ${id}`);
  return sent;
};

const isInvalidated = (cacheManager: ReturnType<typeof makeCacheManager>) =>
  cacheManager.set.mock.calls.some(
    ([key]) => key === 'scheduled-tasks:list-epoch:user-1',
  );

describe('ScheduledTaskBudgetsService: summary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers the stored default, the effective default and the live task count', async () => {
    const { service } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [
        ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => follower(id)),
        fired('once_1'),
        fired('once_2'),
        { ...follower('gone'), isDeleted: true },
      ],
    });

    expect(
      await service.getScheduledTaskBudgetSummary('token', BUCKET, true),
    ).toEqual({
      defaultBudget: 'PRJ/team-a',
      effectiveDefaultBudget: 'PRJ/team-a',
      syncPending: false,
      taskCount: 6,
    });
  });

  it('keeps a revoked stored default as stored and resolves the effective one to the Core default', async () => {
    const { service } = setup({ storedDefault: 'PRJ/old' });

    expect(
      await service.getScheduledTaskBudgetSummary('token', BUCKET),
    ).toEqual({
      defaultBudget: 'PRJ/old',
      effectiveDefaultBudget: 'ORG/personal',
      syncPending: false,
    });
  });

  it('answers null for both defaults when nothing resolves and reports the pending flag', async () => {
    const { service } = setup({ coreDefault: null, isPending: true });

    expect(
      await service.getScheduledTaskBudgetSummary('token', BUCKET),
    ).toEqual({
      defaultBudget: null,
      effectiveDefaultBudget: null,
      syncPending: true,
    });
  });

  it('makes no DIAL Scheduler call without the task count', async () => {
    const { service, scheduler } = setup({ schedules: [follower('a')] });

    const summary = await service.getScheduledTaskBudgetSummary(
      'token',
      BUCKET,
    );

    expect(summary).not.toHaveProperty('taskCount');
    expect(scheduler.fetchCore).not.toHaveBeenCalled();
  });

  it('pages the list by offset until a short page', async () => {
    const schedules = Array.from({ length: 101 }, (_, index) =>
      follower(`s${index}`),
    );
    const { service, scheduler } = setup({ schedules });

    const summary = await service.getScheduledTaskBudgetSummary(
      'token',
      BUCKET,
      true,
    );

    expect(summary.taskCount).toBe(101);
    expect(
      scheduler.callsOf('GET').filter((call) => call.path === '(list)'),
    ).toHaveLength(2);
  });
});

describe('ScheduledTaskBudgetsService: task list', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists the live tasks in list order with their budgets', async () => {
    const { service } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [
        follower('s1', 'PRJ/team-a'),
        explicit('s2', 'ORG/personal'),
        explicit('s3', 'PRJ/team-b'),
      ],
    });

    expect(await service.listScheduledTaskBudgets('token', BUCKET)).toEqual({
      effectiveDefaultBudget: 'PRJ/team-a',
      tasks: [
        {
          id: 's1',
          displayName: 'Task s1',
          budget: 'PRJ/team-a',
          budgetFollowsDefault: true,
        },
        {
          id: 's2',
          displayName: 'Task s2',
          budget: 'ORG/personal',
          budgetFollowsDefault: false,
        },
        {
          id: 's3',
          displayName: 'Task s3',
          budget: 'PRJ/team-b',
          budgetFollowsDefault: false,
        },
      ],
    });
  });

  it('drops a fired one-time task and a deleted one without reading them', async () => {
    const { service, scheduler } = setup({
      schedules: [
        follower('live'),
        fired('once'),
        { ...follower('gone'), isDeleted: true },
      ],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token', BUCKET);

    expect(tasks.map(({ id }) => id)).toEqual(['live']);
    expect(scheduler.calls.map((call) => call.path)).not.toContain('once');
    expect(scheduler.calls.map((call) => call.path)).not.toContain('gone');
    expect(
      scheduler.calls.filter((call) => call.path === 'once/runs'),
    ).toHaveLength(1);
  });

  it('lists a one-time task that was paused before it fired', async () => {
    const { service } = setup({
      schedules: [
        { ...follower('once'), trigger: DATE, nextRunTime: null, runs: [] },
      ],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token', BUCKET);

    expect(tasks.map(({ id }) => id)).toEqual(['once']);
  });

  it('lists a paused recurring task whose window is still open', async () => {
    const { service } = setup({
      schedules: [follower('cron', undefined, { nextRunTime: null })],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token', BUCKET);

    expect(tasks.map(({ id }) => id)).toEqual(['cron']);
  });

  it('drops a recurring task whose window has closed', async () => {
    const { service } = setup({
      schedules: [
        follower('expired', undefined, {
          nextRunTime: null,
          trigger: {
            cron: { fields: { minute: '0' }, end_date: '2020-01-01T00:00:00Z' },
          },
        }),
        follower('live'),
      ],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token', BUCKET);

    expect(tasks.map(({ id }) => id)).toEqual(['live']);
  });

  it('fails the whole request when one schedule cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service } = setup({
      schedules: [
        follower('ok'),
        follower('broken', undefined, { getStatus: 500 }),
      ],
    });

    await expect(
      service.listScheduledTaskBudgets('token', BUCKET),
    ).rejects.toMatchObject({
      status: 502,
    });
  });

  it('reads at most four schedules at once', async () => {
    const { service, scheduler } = setup({
      schedules: Array.from({ length: 12 }, (_, index) =>
        follower(`s${index}`),
      ),
    });

    await service.listScheduledTaskBudgets('token', BUCKET);

    expect(scheduler.maxInFlight()).toBeLessThanOrEqual(4);
    expect(scheduler.maxInFlight()).toBeGreaterThan(1);
  });
});

describe('ScheduledTaskBudgetsService: save', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rewrites the followers when the tasks default changes and leaves explicit tasks alone', async () => {
    const { service, scheduler, userConfig, cacheManager } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [
        follower('sched_1', 'PRJ/team-a'),
        explicit('sched_2', 'ORG/personal'),
      ],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        defaultBudget: 'PRJ/research',
      },
    );

    expect(result).toEqual({
      defaultBudget: 'PRJ/research',
      syncPending: false,
      updated: ['sched_1'],
      failed: [],
    });
    expect(userConfig.updateBudgets).toHaveBeenCalledWith(
      { scheduledTasksDefault: 'PRJ/research' },
      'token',
      BUCKET,
    );
    expect(sentBodyOf(scheduler, 'sched_1').properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/research',
    });
    expect(sentBodyOf(scheduler, 'sched_1').metadata.dial_chat_budget).toBe(
      'default',
    );
    expect(putOf(scheduler, 'sched_2')).toBeUndefined();
    expect(isInvalidated(cacheManager)).toBe(true);
  });

  it('moves the followers to the Core default for an empty body while no tasks default is stored', async () => {
    const { service, scheduler } = setup({
      coreDefault: 'PRJ/team-a',
      schedules: [
        follower('s1', 'ORG/personal'),
        follower('s2', 'PRJ/team-a'),
        follower('s3'),
        explicit('s4', 'ORG/personal'),
      ],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {},
    );

    expect(result.updated.sort()).toEqual(['s1', 's3']);
    expect(sentBodyOf(scheduler, 's1').properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
  });

  it('writes an explicit change of one task with the explicit mark', async () => {
    const { service, scheduler } = setup({
      schedules: [explicit('sched_2', 'ORG/personal')],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        tasks: [{ id: 'sched_2', budget: 'PRJ/team-a' }],
      },
    );

    expect(result.updated).toEqual(['sched_2']);
    const sent = sentBodyOf(scheduler, 'sched_2');
    expect(sent.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
    expect(sent.metadata.dial_chat_budget).toBe('explicit');
  });

  it('resets a task to Default with the effective default', async () => {
    const { service, scheduler } = setup({
      schedules: [explicit('sched_2', 'PRJ/team-a')],
    });

    await service.saveScheduledTaskBudgets('user-1', 'token', BUCKET, {
      tasks: [{ id: 'sched_2', budget: null }],
    });

    const sent = sentBodyOf(scheduler, 'sched_2');
    expect(sent.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'ORG/personal',
    });
    expect(sent.metadata.dial_chat_budget).toBe('default');
  });

  it('clears the stored default with null and moves followers to the Core default', async () => {
    const { service, userConfig, scheduler } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [follower('s1', 'PRJ/team-a')],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        defaultBudget: null,
      },
    );

    expect(result.defaultBudget).toBeNull();
    expect(userConfig.updateBudgets).toHaveBeenCalledWith(
      { scheduledTasksDefault: null },
      'token',
      BUCKET,
    );
    expect(sentBodyOf(scheduler, 's1').properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'ORG/personal',
    });
  });

  it('reports a Scheduler 403 as signInRequired, writes the others, and sets the pending flag', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, userConfig } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [
        follower('ok', 'PRJ/team-a'),
        follower('blocked', 'PRJ/team-a', { putStatus: 403 }),
      ],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        defaultBudget: 'PRJ/research',
      },
    );

    expect(result.updated).toEqual(['ok']);
    expect(result.failed).toEqual([{ id: 'blocked', code: 'signInRequired' }]);
    expect(result.syncPending).toBe(true);
    expect(userConfig.updateBudgets).toHaveBeenLastCalledWith(
      { scheduledTasksSyncPending: true },
      'token',
      BUCKET,
    );
  });

  it.each([
    [502, 'signInStateUnknown'],
    [404, 'notFound'],
    [409, 'notFound'],
    [400, 'upstreamError'],
  ])('maps a Scheduler %i on the PUT to %s', async (status, code) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service } = setup({
      schedules: [explicit('s1', 'ORG/personal', { putStatus: status })],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        tasks: [{ id: 's1', budget: 'PRJ/team-a' }],
      },
    );

    expect(result.failed).toEqual([{ id: 's1', code }]);
    expect(result.updated).toEqual([]);
  });

  it('does not set the pending flag for a failure that is not a sign-in problem', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, userConfig } = setup({
      schedules: [explicit('s1', 'ORG/personal', { putStatus: 404 })],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        tasks: [{ id: 's1', budget: 'PRJ/team-a' }],
      },
    );

    expect(result.syncPending).toBe(false);
    expect(userConfig.updateBudgets).not.toHaveBeenCalled();
  });

  it('keeps a paused recurring task paused after the rewrite', async () => {
    const { service, scheduler } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [follower('paused', 'PRJ/team-a', { nextRunTime: null })],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        defaultBudget: 'PRJ/research',
      },
    );

    expect(result.updated).toEqual(['paused']);
    const order = scheduler.calls
      .filter((call) => call.method !== 'GET')
      .map((call) => `${call.method} ${call.path}`);
    expect(order).toEqual(['PUT paused', 'POST paused/pause']);
  });

  it('reports repauseFailed when the task could not be paused again, and still counts the write', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, cacheManager } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [
        follower('paused', 'PRJ/team-a', {
          nextRunTime: null,
          pauseStatus: 502,
        }),
      ],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        defaultBudget: 'PRJ/research',
      },
    );

    expect(result.failed).toEqual([{ id: 'paused', code: 'repauseFailed' }]);
    expect(result.updated).toEqual([]);
    expect(isInvalidated(cacheManager)).toBe(true);
  });

  it('never calls the Scheduler for a fired one-time task', async () => {
    const { service, scheduler } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [fired('once')],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        defaultBudget: 'PRJ/research',
      },
    );

    expect(result.updated).toEqual([]);
    expect(scheduler.calls.filter((call) => call.path === 'once')).toEqual([]);
    expect(scheduler.callsOf('PUT')).toEqual([]);
  });

  it('reports a named task that is not a live schedule as notFound', async () => {
    const { service } = setup({ schedules: [fired('once')] });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        tasks: [
          { id: 'once', budget: 'PRJ/team-a' },
          { id: 'missing', budget: null },
        ],
      },
    );

    expect(result.failed).toEqual([
      { id: 'once', code: 'notFound' },
      { id: 'missing', code: 'notFound' },
    ]);
  });

  it('refuses a default the caller does not hold and writes nothing', async () => {
    const { service, scheduler, userConfig, cacheManager } = setup({
      schedules: [follower('s1', 'ORG/personal')],
    });

    await expect(
      service.saveScheduledTaskBudgets('user-1', 'token', BUCKET, {
        defaultBudget: 'PRJ/other',
      }),
    ).rejects.toMatchObject({
      response: { code: 'scheduledTaskBudgetNotHeld' },
    });

    expect(userConfig.updateBudgets).not.toHaveBeenCalled();
    expect(scheduler.fetchCore).not.toHaveBeenCalled();
    expect(isInvalidated(cacheManager)).toBe(false);
  });

  it('refuses a task budget the caller does not hold before writing anything', async () => {
    const { service, scheduler, userConfig } = setup({
      schedules: [explicit('s1', 'ORG/personal')],
    });

    await expect(
      service.saveScheduledTaskBudgets('user-1', 'token', BUCKET, {
        defaultBudget: 'PRJ/team-a',
        tasks: [{ id: 's1', budget: 'PRJ/other' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(userConfig.updateBudgets).not.toHaveBeenCalled();
    expect(scheduler.fetchCore).not.toHaveBeenCalled();
  });

  it('answers 403 for a body with changes when the administrator consent is missing', async () => {
    const { service, scheduler, userConfig } = setup({
      externalServices: SIGNED_OUT,
      schedules: [follower('s1')],
    });

    await expect(
      service.saveScheduledTaskBudgets('user-1', 'token', BUCKET, {
        defaultBudget: 'PRJ/team-a',
      }),
    ).rejects.toMatchObject({
      response: { code: 'scheduledTaskAdminConsentRequired' },
    });

    expect(scheduler.fetchCore).not.toHaveBeenCalled();
    expect(userConfig.updateBudgets).not.toHaveBeenCalled();
  });

  it('records the pending repair for an empty body when the administrator consent is missing', async () => {
    const { service, scheduler, userConfig, cacheManager } = setup({
      externalServices: SIGNED_OUT,
      storedDefault: 'PRJ/team-a',
      schedules: [follower('s1')],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {},
    );

    expect(result).toEqual({
      defaultBudget: 'PRJ/team-a',
      syncPending: true,
      updated: [],
      failed: [],
    });
    expect(userConfig.updateBudgets).toHaveBeenCalledWith(
      { scheduledTasksSyncPending: true },
      'token',
      BUCKET,
    );
    expect(scheduler.fetchCore).not.toHaveBeenCalled();
    expect(isInvalidated(cacheManager)).toBe(false);
  });

  it('clears the pending flag when a later empty save repairs every stale follower', async () => {
    const { service, userConfig } = setup({
      isPending: true,
      coreDefault: 'PRJ/team-a',
      schedules: [follower('s1', 'ORG/personal')],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {},
    );

    expect(result.syncPending).toBe(false);
    expect(result.updated).toEqual(['s1']);
    expect(userConfig.updateBudgets).toHaveBeenLastCalledWith(
      { scheduledTasksSyncPending: false },
      'token',
      BUCKET,
    );
  });

  it('keeps the pending flag when a failure remains that is not a sign-in problem', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, userConfig } = setup({
      isPending: true,
      coreDefault: 'PRJ/team-a',
      schedules: [follower('s1', 'ORG/personal', { putStatus: 409 })],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {},
    );

    expect(result.syncPending).toBe(true);
    expect(userConfig.updateBudgets).not.toHaveBeenCalled();
  });

  it('strips the legacy url and keeps every other stored field and metadata key', async () => {
    const { service, scheduler } = setup({
      coreDefault: 'PRJ/team-a',
      schedules: [
        follower('s1', 'ORG/personal', {
          description: 'Weekly',
          metadata: { other: 'x' },
          headers: { 'X-DIAL-BUDGET': 'ORG/personal', 'X-Custom': 'keep' },
          properties: { url: 'http://legacy/chat' },
        }),
      ],
    });

    await service.saveScheduledTaskBudgets('user-1', 'token', BUCKET, {});

    const sent = sentBodyOf(scheduler, 's1');
    expect(sent.properties).not.toHaveProperty('url');
    expect(sent).toEqual({
      display_name: 'Task s1',
      service_id: 'my-oauth-service',
      description: 'Weekly',
      trigger: CRON,
      timezone: 'Europe/Berlin',
      metadata: { dial_chat_budget: 'default', other: 'x' },
      properties: {
        target_type: 'chat_completion',
        api_version: '2024-10-21',
        create_conversation: true,
        retry: { attempts: 3 },
        timeout: 30,
        extra_headers: { 'X-Custom': 'keep', 'X-DIAL-BUDGET': 'PRJ/team-a' },
        payload: { stream: true, messages: [], model: 'model' },
      },
    });
  });

  it('writes at most four schedules at once', async () => {
    const { service, scheduler } = setup({
      coreDefault: 'PRJ/team-a',
      schedules: Array.from({ length: 12 }, (_, index) =>
        follower(`s${index}`, 'ORG/personal'),
      ),
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {},
    );

    expect(result.updated).toHaveLength(12);
    expect(scheduler.maxInFlight()).toBeLessThanOrEqual(4);
  });

  it('reports a schedule that cannot be read while planning and sets the pending flag for a sign-in failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service } = setup({
      coreDefault: 'PRJ/team-a',
      schedules: [
        follower('ok', 'ORG/personal'),
        follower('broken', 'ORG/personal', { getStatus: 500 }),
      ],
    });

    const result = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {},
    );

    expect(result.updated).toEqual(['ok']);
    expect(result.failed).toEqual([
      { id: 'broken', code: 'signInStateUnknown' },
    ]);
    expect(result.syncPending).toBe(true);
  });

  it('is safe to repeat: a second identical save writes nothing', async () => {
    const { service, scheduler } = setup({
      storedDefault: 'PRJ/team-a',
      schedules: [follower('s1', 'PRJ/team-a')],
    });

    await service.saveScheduledTaskBudgets('user-1', 'token', BUCKET, {
      defaultBudget: 'PRJ/research',
    });
    const putsAfterFirst = scheduler.callsOf('PUT').length;
    const second = await service.saveScheduledTaskBudgets(
      'user-1',
      'token',
      BUCKET,
      {
        defaultBudget: 'PRJ/research',
      },
    );

    expect(putsAfterFirst).toBe(1);
    expect(second.updated).toEqual([]);
    expect(scheduler.callsOf('PUT')).toHaveLength(1);
  });

  it('does not invalidate the list cache when nothing was written', async () => {
    const { service, cacheManager } = setup({
      schedules: [follower('s1', 'ORG/personal')],
    });

    await service.saveScheduledTaskBudgets('user-1', 'token', BUCKET, {});

    expect(isInvalidated(cacheManager)).toBe(false);
  });
});
