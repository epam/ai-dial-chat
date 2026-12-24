import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createScheduledTasksService,
  makeCacheManager,
  makeConfigService,
  makeDialClient,
  makeExternalServices,
  makeSchedulerConsent,
  makeUserBudgets,
} from './scheduled-tasks.fixtures';

const HELD = ['PRJ/team-a', 'PRJ/team-b', 'ORG/personal'];
const SIGNED_OUT = makeExternalServices({
  authenticationType: 'DIAL_NATIVE',
  appLevelAuthStatus: 'SIGNED_OUT',
});

interface SentBody {
  properties: {
    dial: Record<string, unknown>;
    extra_headers: Record<string, string>;
    [key: string]: unknown;
  };
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

interface FakeSchedule {
  id: string;
  trigger?: Record<string, unknown>;
  nextRunTime?: string | null;
  isDeleted?: boolean;
  headers?: Record<string, string>;
  dial?: Record<string, unknown> | null;
  runs?: Record<string, unknown>[];
  getStatus?: number;
  putStatus?: number;
  pauseStatus?: number;
  properties?: Record<string, unknown>;
  metadata?: Record<string, unknown> | null;
  description?: string;
}

const ACTIVE = '2027-01-01T09:00:00.000Z';
const CRON = { cron: { fields: { minute: '0' } } };
const DATE = { date: '2027-06-01T09:00:00.000Z' };

const task = (
  id: string,
  overrides: Partial<FakeSchedule> = {},
): FakeSchedule => ({
  id,
  trigger: CRON,
  nextRunTime: ACTIVE,
  ...overrides,
});

const explicit = (
  id: string,
  budget: string,
  overrides: Partial<FakeSchedule> = {},
): FakeSchedule =>
  task(id, {
    dial: { budget, create_conversation: true },
    headers: { 'X-DIAL-BUDGET': budget },
    ...overrides,
  });

const dflt = (id: string, overrides: Partial<FakeSchedule> = {}) =>
  task(id, { dial: { budget: null, create_conversation: true }, ...overrides });

const fired = (id: string): FakeSchedule => ({
  id,
  trigger: DATE,
  nextRunTime: null,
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
  ...(schedule.metadata !== undefined ? { metadata: schedule.metadata } : {}),
  properties: {
    target_type: 'chat_completion',
    api_version: '2024-10-21',
    create_conversation: true,
    ...(schedule.dial !== undefined ? { dial: schedule.dial } : {}),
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
const makeScheduler = (
  schedules: FakeSchedule[],
  listResponse?: (offset: number, limit: number) => unknown,
) => {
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
        if (listResponse) return respond(listResponse(offset, limit));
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
        schedule.dial = sent.properties.dial;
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
  externalServices,
  listResponse,
}: {
  schedules?: FakeSchedule[];
  held?: string[];
  externalServices?: ReturnType<typeof makeExternalServices>;
  listResponse?: (offset: number, limit: number) => unknown;
} = {}) => {
  const scheduler = makeScheduler(schedules, listResponse);
  const userBudgets = makeUserBudgets(held, 'ORG/personal');
  const cacheManager = makeCacheManager();
  const service = createScheduledTasksService(
    makeDialClient(scheduler.fetchCore),
    makeConfigService('scheduler-app') as never,
    cacheManager as never,
    { resolveDeploymentItem: vi.fn() } as never,
    makeSchedulerConsent(externalServices) as never,
    userBudgets,
  );
  return { service, scheduler, userBudgets, cacheManager, schedules };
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

describe('ScheduledTaskBudgetsService: task list', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists the live tasks in list order with their budgets, null for Default, and reads no DIAL Core budgets', async () => {
    const { service, userBudgets } = setup({
      schedules: [
        dflt('s1'),
        explicit('s2', 'ORG/personal'),
        task('s3', { headers: { 'x-dial-budget': 'PRJ/team-b' } }),
        task('s4'),
      ],
    });

    expect(await service.listScheduledTaskBudgets('token')).toEqual({
      tasks: [
        { id: 's1', displayName: 'Task s1', budget: null },
        { id: 's2', displayName: 'Task s2', budget: 'ORG/personal' },
        { id: 's3', displayName: 'Task s3', budget: 'PRJ/team-b' },
        { id: 's4', displayName: 'Task s4', budget: null },
      ],
    });
    expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
  });

  it('pages the list by offset until a short page', async () => {
    const schedules = Array.from({ length: 101 }, (_, index) =>
      dflt(`s${index}`),
    );
    const { service, scheduler } = setup({ schedules });

    const { tasks } = await service.listScheduledTaskBudgets('token');

    expect(tasks).toHaveLength(101);
    expect(
      scheduler.callsOf('GET').filter((call) => call.path === '(list)'),
    ).toHaveLength(2);
  });

  describe('list paging', () => {
    const listCalls = (scheduler: ReturnType<typeof makeScheduler>) =>
      scheduler.callsOf('GET').filter((call) => call.path === '(list)');

    it('takes a bare array once, even when it fills a page', async () => {
      const schedules = Array.from({ length: 100 }, (_, index) =>
        dflt(`s${index}`),
      );
      const { service, scheduler } = setup({
        schedules,
        listResponse: () => schedules.map(listItemOf),
      });

      const { tasks } = await service.listScheduledTaskBudgets('token');

      expect(tasks).toHaveLength(100);
      expect(listCalls(scheduler)).toHaveLength(1);
    });

    it('stops at the page cap and warns when full pages never end', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const { service, scheduler } = setup({
        schedules: [],
        /*
         * Unique deleted items keep all 50 pages full without triggering
         * 5,000 unrelated detail requests after the pagination check.
         */
        listResponse: (offset) => ({
          results: Array.from({ length: 100 }, (_, index) =>
            listItemOf(dflt(`p${offset}-${index}`, { isDeleted: true })),
          ),
        }),
      });

      const { tasks } = await service.listScheduledTaskBudgets('token');

      expect(listCalls(scheduler)).toHaveLength(50);
      expect(tasks).toHaveLength(0);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('50 pages'));
    });

    it('stops once offset plus the page reaches count', async () => {
      const schedules = Array.from({ length: 200 }, (_, index) =>
        dflt(`s${index}`),
      );
      const { service, scheduler } = setup({
        schedules,
        listResponse: (offset, limit) => ({
          count: 200,
          results: schedules.slice(offset, offset + limit).map(listItemOf),
        }),
      });

      const { tasks } = await service.listScheduledTaskBudgets('token');

      expect(tasks).toHaveLength(200);
      expect(listCalls(scheduler)).toHaveLength(2);
    });

    it('stops when next is null', async () => {
      const schedules = Array.from({ length: 100 }, (_, index) =>
        dflt(`s${index}`),
      );
      const { service, scheduler } = setup({
        schedules,
        listResponse: () => ({
          next: null,
          results: schedules.map(listItemOf),
        }),
      });

      await service.listScheduledTaskBudgets('token');

      expect(listCalls(scheduler)).toHaveLength(1);
    });

    it('lists a schedule that appears on two pages once, keeping the first', async () => {
      const first = Array.from({ length: 100 }, (_, index) =>
        dflt(`s${index}`),
      );
      const second = [dflt('s0', { description: 'again' }), dflt('s100')];
      const { service } = setup({
        schedules: [...first, dflt('s100')],
        listResponse: (offset) => ({
          results: (offset === 0 ? first : second).map(listItemOf),
        }),
      });

      const { tasks } = await service.listScheduledTaskBudgets('token');

      expect(
        tasks.map(({ id }) => id).filter((id) => id === 's0'),
      ).toHaveLength(1);
      expect(tasks).toHaveLength(101);
    });
  });

  it('drops a schedule that is deleted between the list and its read', async () => {
    const { service } = setup({
      schedules: [dflt('a'), dflt('vanished', { getStatus: 404 }), dflt('c')],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token');

    expect(tasks.map(({ id }) => id)).toEqual(['a', 'c']);
  });

  it('drops a fired one-time task and a deleted one without reading them', async () => {
    const { service, scheduler } = setup({
      schedules: [
        dflt('live'),
        fired('once'),
        { ...dflt('gone'), isDeleted: true },
      ],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token');

    expect(tasks.map(({ id }) => id)).toEqual(['live']);
    expect(scheduler.calls.map((call) => call.path)).not.toContain('once');
    expect(scheduler.calls.map((call) => call.path)).not.toContain('gone');
    expect(
      scheduler.calls.filter((call) => call.path === 'once/runs'),
    ).toHaveLength(1);
  });

  it('lists a one-time task that was paused before it fired', async () => {
    const { service } = setup({
      schedules: [{ ...dflt('once'), trigger: DATE, nextRunTime: null }],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token');

    expect(tasks.map(({ id }) => id)).toEqual(['once']);
  });

  it('lists a paused recurring task whose window is still open', async () => {
    const { service } = setup({
      schedules: [dflt('cron', { nextRunTime: null })],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token');

    expect(tasks.map(({ id }) => id)).toEqual(['cron']);
  });

  it('drops a recurring task whose window has closed', async () => {
    const { service } = setup({
      schedules: [
        dflt('expired', {
          nextRunTime: null,
          trigger: {
            cron: { fields: { minute: '0' }, end_date: '2020-01-01T00:00:00Z' },
          },
        }),
        dflt('live'),
      ],
    });

    const { tasks } = await service.listScheduledTaskBudgets('token');

    expect(tasks.map(({ id }) => id)).toEqual(['live']);
  });

  it('fails the whole request when one schedule cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service } = setup({
      schedules: [dflt('ok'), dflt('broken', { getStatus: 500 })],
    });

    await expect(
      service.listScheduledTaskBudgets('token'),
    ).rejects.toMatchObject({ status: 502 });
  });

  it('reads at most four schedules at once', async () => {
    const { service, scheduler } = setup({
      schedules: Array.from({ length: 12 }, (_, index) => dflt(`s${index}`)),
    });

    await service.listScheduledTaskBudgets('token');

    expect(scheduler.maxInFlight()).toBeLessThanOrEqual(4);
    expect(scheduler.maxInFlight()).toBeGreaterThan(1);
  });
});

describe('ScheduledTaskBudgetsService: save', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const save = (
    service: ReturnType<typeof setup>['service'],
    tasks: { id: string; budget: string | null }[],
  ) => service.saveScheduledTaskBudgets('user-1', 'token', { tasks });

  it('writes an explicit budget to dial and the header and answers the per-task result', async () => {
    const { service, scheduler, cacheManager } = setup({
      schedules: [dflt('sched_2')],
    });

    const result = await save(service, [
      { id: 'sched_2', budget: 'PRJ/team-a' },
    ]);

    expect(result).toEqual({
      updated: ['sched_2'],
      repauseFailed: [],
      failed: [],
    });
    const sent = sentBodyOf(scheduler, 'sched_2');
    expect(sent.properties.dial).toEqual({
      budget: 'PRJ/team-a',
      create_conversation: true,
    });
    expect(sent.properties.create_conversation).toBe(true);
    expect(sent.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
    expect(isInvalidated(cacheManager)).toBe(true);
  });

  it('resets a task to Default: null dial budget, budget header removed, other headers kept, no Core read', async () => {
    const { service, scheduler, userBudgets } = setup({
      schedules: [
        explicit('sched_2', 'ORG/personal', {
          headers: { 'X-DIAL-BUDGET': 'ORG/personal', 'X-Trace': '1' },
        }),
      ],
    });

    const result = await save(service, [{ id: 'sched_2', budget: null }]);

    expect(result.updated).toEqual(['sched_2']);
    const sent = sentBodyOf(scheduler, 'sched_2');
    expect(sent.properties.dial.budget).toBeNull();
    expect(sent.properties.extra_headers).toEqual({ 'X-Trace': '1' });
    expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
  });

  it('removes a legacy budget header stored in lower case when resetting', async () => {
    const { service, scheduler } = setup({
      schedules: [task('s1', { headers: { 'x-dial-budget': 'ORG/personal' } })],
    });

    await save(service, [{ id: 's1', budget: null }]);

    expect(sentBodyOf(scheduler, 's1').properties.extra_headers).toEqual({});
  });

  it('checks all explicit budgets with one Core read', async () => {
    const { service, userBudgets } = setup({
      schedules: [dflt('a'), dflt('b'), dflt('c')],
    });

    await save(service, [
      { id: 'a', budget: 'PRJ/team-a' },
      { id: 'b', budget: 'PRJ/team-a' },
      { id: 'c', budget: 'PRJ/team-b' },
    ]);

    expect(userBudgets.getUserBudgets).toHaveBeenCalledTimes(1);
  });

  it('writes only the named tasks', async () => {
    const { service, scheduler } = setup({
      schedules: [dflt('sched_1'), dflt('sched_2'), dflt('sched_3')],
    });

    await save(service, [{ id: 'sched_2', budget: 'PRJ/team-a' }]);

    expect(scheduler.callsOf('PUT').map((call) => call.path)).toEqual([
      'sched_2',
    ]);
    expect(scheduler.callsOf('GET').map((call) => call.path)).not.toContain(
      '(list)',
    );
  });

  it('strips the legacy url and keeps every other stored field, header and metadata key', async () => {
    const { service, scheduler } = setup({
      schedules: [
        explicit('s1', 'ORG/personal', {
          description: 'Weekly',
          metadata: { other: 'x' },
          headers: { 'X-DIAL-BUDGET': 'ORG/personal', 'X-Custom': 'keep' },
          properties: { url: 'http://legacy/chat', unmodelled: { a: 1 } },
          dial: {
            budget: 'ORG/personal',
            create_conversation: true,
            future: 'kept',
          },
        }),
      ],
    });

    await save(service, [{ id: 's1', budget: 'PRJ/team-a' }]);

    const sent = sentBodyOf(scheduler, 's1');
    expect(sent.properties).not.toHaveProperty('url');
    expect(sent).toEqual({
      display_name: 'Task s1',
      service_id: 'my-oauth-service',
      description: 'Weekly',
      trigger: CRON,
      timezone: 'Europe/Berlin',
      metadata: { other: 'x' },
      properties: {
        target_type: 'chat_completion',
        api_version: '2024-10-21',
        create_conversation: true,
        dial: {
          budget: 'PRJ/team-a',
          create_conversation: true,
          future: 'kept',
        },
        retry: { attempts: 3 },
        timeout: 30,
        extra_headers: { 'X-Custom': 'keep', 'X-DIAL-BUDGET': 'PRJ/team-a' },
        payload: { stream: true, messages: [], model: 'model' },
        unmodelled: { a: 1 },
      },
    });
  });

  it('sends no metadata when the stored schedule has none', async () => {
    const { service, scheduler } = setup({ schedules: [dflt('s1')] });

    await save(service, [{ id: 's1', budget: 'PRJ/team-a' }]);

    expect(sentBodyOf(scheduler, 's1')).not.toHaveProperty('metadata');
  });

  it('reports a Scheduler 403 as signInRequired and writes the others', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service } = setup({
      schedules: [dflt('ok'), dflt('blocked', { putStatus: 403 })],
    });

    const result = await save(service, [
      { id: 'ok', budget: 'PRJ/team-a' },
      { id: 'blocked', budget: 'PRJ/team-a' },
    ]);

    expect(result.updated).toEqual(['ok']);
    expect(result.failed).toEqual([{ id: 'blocked', code: 'signInRequired' }]);
  });

  it.each([502, 404, 409, 400])(
    'maps a Scheduler %i on the PUT to upstreamError',
    async (status) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { service } = setup({
        schedules: [dflt('s1', { putStatus: status })],
      });

      const result = await save(service, [{ id: 's1', budget: 'PRJ/team-a' }]);

      expect(result.failed).toEqual([{ id: 's1', code: 'upstreamError' }]);
      expect(result.updated).toEqual([]);
    },
  );

  it('maps a Scheduler 403 on the GET to signInRequired', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, scheduler } = setup({
      schedules: [dflt('s1', { getStatus: 403 })],
    });

    const result = await save(service, [{ id: 's1', budget: null }]);

    expect(result.failed).toEqual([{ id: 's1', code: 'signInRequired' }]);
    expect(scheduler.callsOf('PUT')).toEqual([]);
  });

  it('keeps a paused recurring task paused after the rewrite', async () => {
    const { service, scheduler } = setup({
      schedules: [dflt('paused', { nextRunTime: null })],
    });

    const result = await save(service, [
      { id: 'paused', budget: 'PRJ/team-a' },
    ]);

    expect(result).toEqual({
      updated: ['paused'],
      repauseFailed: [],
      failed: [],
    });
    const order = scheduler.calls
      .filter((call) => call.method !== 'GET')
      .map((call) => `${call.method} ${call.path}`);
    expect(order).toEqual(['PUT paused', 'POST paused/pause']);
  });

  it('reports a failed re-pause in updated and repauseFailed, not in failed, and invalidates the cache', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, cacheManager } = setup({
      schedules: [dflt('paused', { nextRunTime: null, pauseStatus: 502 })],
    });

    const result = await save(service, [
      { id: 'paused', budget: 'PRJ/team-a' },
    ]);

    expect(result).toEqual({
      updated: ['paused'],
      repauseFailed: ['paused'],
      failed: [],
    });
    expect(isInvalidated(cacheManager)).toBe(true);
  });

  it('never writes a fired one-time task and reports it as upstreamError', async () => {
    const { service, scheduler } = setup({ schedules: [fired('once')] });

    const result = await save(service, [{ id: 'once', budget: 'PRJ/team-a' }]);

    expect(result.updated).toEqual([]);
    expect(result.failed).toEqual([{ id: 'once', code: 'upstreamError' }]);
    expect(scheduler.callsOf('PUT')).toEqual([]);
  });

  it('never writes a deleted task and reports a missing one as upstreamError', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, scheduler } = setup({
      schedules: [{ ...dflt('gone'), isDeleted: true }],
    });

    const result = await save(service, [
      { id: 'gone', budget: null },
      { id: 'missing', budget: null },
    ]);

    expect(result.failed).toEqual([
      { id: 'gone', code: 'upstreamError' },
      { id: 'missing', code: 'upstreamError' },
    ]);
    expect(scheduler.callsOf('PUT')).toEqual([]);
  });

  it('does not invalidate the list cache when nothing was written', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { service, cacheManager } = setup({
      schedules: [dflt('s1', { putStatus: 400 })],
    });

    await save(service, [{ id: 's1', budget: null }]);

    expect(isInvalidated(cacheManager)).toBe(false);
  });

  it('refuses a budget the caller does not hold and writes nothing', async () => {
    const { service, scheduler, cacheManager } = setup({
      schedules: [dflt('s1'), dflt('s2')],
    });

    await expect(
      save(service, [
        { id: 's1', budget: 'PRJ/team-a' },
        { id: 's2', budget: 'PRJ/other' },
      ]),
    ).rejects.toMatchObject({
      response: { code: 'budgetNotHeld', field: 'budget' },
    });

    expect(scheduler.fetchCore).not.toHaveBeenCalled();
    expect(isInvalidated(cacheManager)).toBe(false);
  });

  it('answers 403 scheduledTaskAdminConsentRequired and writes nothing when the consent is missing', async () => {
    const { service, scheduler, userBudgets } = setup({
      externalServices: SIGNED_OUT,
      schedules: [dflt('s1')],
    });

    await expect(
      save(service, [{ id: 's1', budget: 'PRJ/team-a' }]),
    ).rejects.toMatchObject({
      response: { code: 'scheduledTaskAdminConsentRequired' },
    });

    expect(scheduler.fetchCore).not.toHaveBeenCalled();
    expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
  });

  it('writes at most four schedules at once', async () => {
    const { service, scheduler } = setup({
      schedules: Array.from({ length: 12 }, (_, index) => dflt(`s${index}`)),
    });

    const result = await save(
      service,
      Array.from({ length: 12 }, (_, index) => ({
        id: `s${index}`,
        budget: 'PRJ/team-a',
      })),
    );

    expect(result.updated).toHaveLength(12);
    expect(scheduler.maxInFlight()).toBeLessThanOrEqual(4);
  });

  it('is safe to repeat: a second identical save writes the same absolute value', async () => {
    const { service, scheduler } = setup({ schedules: [dflt('s1')] });

    await save(service, [{ id: 's1', budget: 'PRJ/team-a' }]);
    await save(service, [{ id: 's1', budget: 'PRJ/team-a' }]);

    const [first, second] = scheduler.callsOf('PUT');
    expect(second.body).toEqual(first.body);
  });
});
