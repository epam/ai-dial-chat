import {
  BadGatewayException,
  ForbiddenException,
  ConflictException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserBudgetErrorCode } from '../../user-budgets/types/user-budget-error-code.enum';
import { ScheduledTaskRunStatus } from '../dto/scheduled-task-run.dto';
import { ScheduledTaskErrorCode } from '../types/scheduled-task-error-code.enum';
import {
  createScheduledTasksService,
  makeCacheManager,
  makeConfigService,
  makeDialClient,
  makeExternalServices,
  makeSchedulerConsent,
  makeUserBudgets,
} from './scheduled-tasks.fixtures';

let fetchMock: ReturnType<typeof vi.fn>;

describe('scheduled task skill persistence and validation', () => {
  const body = {
    displayName: 'Skill task',
    model: 'model',
    prompt: '',
    trigger: { date: '2026-12-01T09:00:00Z' },
    skillUrls: ['skills/public/report', 'skills/public/summary'],
  };
  const setup = (support: boolean | undefined = true) => {
    let saved = {
      id: 'task',
      display_name: body.displayName,
      trigger: body.trigger,
      next_run_time: '2026-12-01T09:00:00Z',
      properties: {
        payload: {
          model: body.model,
          messages: [
            {
              role: 'user',
              content: '',
              custom_content: {
                skills: body.skillUrls.map((url) => ({ url })),
              },
            },
          ],
        },
      },
    };
    fetchMock = vi.fn((_url, init) => {
      if (init.method !== 'GET') saved = { ...saved, ...JSON.parse(init.body) };
      return Promise.resolve({ ok: true, json: async () => saved });
    });
    const cache = makeCacheManager();
    const deployments = {
      resolveDeploymentItem: vi
        .fn()
        .mockResolvedValue({ features: { skillsSupported: support } }),
    };
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler') as never,
      cache as never,
      deployments as never,
      makeSchedulerConsent() as never,
    );
    return { service, cache, deployments };
  };

  it.each(['model', 'applications/bucket/agent'])(
    'round-trips a skill-only task for %s with the session identity',
    async (model) => {
      const { service, deployments } = setup();
      expect(
        await service.createScheduledTask(
          'user',
          'token',
          { ...body, model },
          'bucket',
        ),
      ).toMatchObject({ prompt: '', skillUrls: body.skillUrls });
      expect(deployments.resolveDeploymentItem).toHaveBeenCalledWith(
        model,
        'token',
        'bucket',
      );
      expect(await service.getScheduledTask('token', 'task')).toMatchObject({
        skillUrls: body.skillUrls,
      });
      expect(
        await service.updateScheduledTask('user', 'token', 'task', {
          ...body,
          skillUrls: undefined,
        }),
      ).toMatchObject({ skillUrls: body.skillUrls });
      expect(
        await service.updateScheduledTask('user', 'token', 'task', {
          ...body,
          skillUrls: ['skills/public/other'],
        }),
      ).toMatchObject({ skillUrls: ['skills/public/other'] });
      expect(
        await service.updateScheduledTask('user', 'token', 'task', {
          ...body,
          prompt: 'Instructions',
          skillUrls: [],
        }),
      ).toMatchObject({ prompt: 'Instructions', skillUrls: [] });
      const [, lastInit] = fetchMock.mock.calls.at(-1)!;
      expect(lastInit.method).toBe('PUT');
      const sent = JSON.parse(lastInit.body);
      expect(sent.properties.payload.stream).toBe(true);
      expect(sent.properties).not.toHaveProperty('stream');
      expect(sent.properties).not.toHaveProperty('url');
      expect(sent.properties.payload.messages[0]).not.toHaveProperty(
        'custom_content',
      );
    },
  );

  it.each([false, undefined])(
    'rejects unsupported or missing capability %s without mutation',
    async (support) => {
      const { service, deployments, cache } = setup();
      deployments.resolveDeploymentItem.mockResolvedValue({
        features: { skillsSupported: support },
      });
      await expect(
        service.createScheduledTask('user', 'token', body),
      ).rejects.toMatchObject({
        response: {
          code: ScheduledTaskErrorCode.SkillUnsupported,
          field: 'skillUrls',
        },
      });
      expect(fetchMock).not.toHaveBeenCalled();
      await expect(
        service.updateScheduledTask('user', 'token', 'task', {
          ...body,
          skillUrls: undefined,
        }),
      ).rejects.toMatchObject({
        response: { code: ScheduledTaskErrorCode.SkillUnsupported },
      });
      expect(
        fetchMock.mock.calls.every(([, init]) => init.method === 'GET'),
      ).toBe(true);
      expect(cache.set).not.toHaveBeenCalled();
    },
  );

  it('rejects empty content on create and removal of the only content on update', async () => {
    const { service, cache, deployments } = setup();
    await expect(
      service.createScheduledTask('user', 'token', {
        ...body,
        prompt: '  ',
        skillUrls: [],
      }),
    ).rejects.toMatchObject({
      response: { code: ScheduledTaskErrorCode.InstructionsOrSkillRequired },
    });
    await expect(
      service.updateScheduledTask('user', 'token', 'task', {
        ...body,
        skillUrls: [],
      }),
    ).rejects.toMatchObject({
      response: { code: ScheduledTaskErrorCode.InstructionsOrSkillRequired },
    });
    expect(deployments.resolveDeploymentItem).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it('does not require deployment lookup for instructions only', async () => {
    const { service, deployments } = setup();
    await service.createScheduledTask('user', 'token', {
      ...body,
      prompt: 'Instructions',
      skillUrls: undefined,
    });
    expect(deployments.resolveDeploymentItem).not.toHaveBeenCalled();
  });

  it.each([
    null,
    new NotFoundException(),
    new ForbiddenException(),
    new BadGatewayException(),
    new ServiceUnavailableException(),
  ])('preserves lookup failures without mutation: %s', async (failure) => {
    const { service, deployments, cache } = setup();
    if (failure) deployments.resolveDeploymentItem.mockRejectedValue(failure);
    else deployments.resolveDeploymentItem.mockResolvedValue(null);
    const result = service.createScheduledTask('user', 'token', body);
    if (
      !failure ||
      failure instanceof NotFoundException ||
      failure instanceof ForbiddenException
    ) {
      await expect(result).rejects.toMatchObject({
        response: { code: ScheduledTaskErrorCode.DeploymentUnavailable },
        status: failure?.getStatus() ?? 404,
      });
    } else await expect(result).rejects.toBe(failure);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });
});

describe('ScheduledTasksService', () => {
  beforeEach(() => {
    fetchMock = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('throws ServiceUnavailableException on first use when SCHEDULER_APP_ID is unset', async () => {
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService(undefined) as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await expect(
      service.getScheduledTask('token', 'sched_123'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('builds the routed-deployment URL from SCHEDULER_APP_ID when configured', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 'sched_123',
          display_name: 'Daily summary',
          trigger: { date: '2026-07-24T09:00:00.000Z' },
        }),
    });

    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.getScheduledTask('token', 'sched_123');

    expect(fetchMock).toHaveBeenCalledWith(
      'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/sched_123',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('caches list results for the same user within the TTL', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          items: [
            {
              id: 'sched_123',
              display_name: 'Daily summary',
              /*
               * a future one-time schedule: neither candidate-gate arm fires, so
               * no completed-state runs check distracts from the caching assertions
               */
              trigger: { date: '2030-07-24T09:00:00.000Z' },
              next_run_time: '2030-07-24T09:00:00.000Z',
            },
          ],
        }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cacheManager.set).toHaveBeenCalledWith(
      'scheduled-tasks:list:user-1:0::0::firstToRun',
      expect.anything(),
      30_000,
    );
  });

  it('forwards limit/offset/search (as name) to the upstream request, and caches per query variant', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token', {
      limit: 12,
      offset: 24,
      search: 'inbox',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/?limit=12&offset=24&name=inbox&order_by=next_run_time&order_dir=asc',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(cacheManager.set).toHaveBeenCalledWith(
      'scheduled-tasks:list:user-1:0:12:24:inbox:firstToRun',
      expect.anything(),
      30_000,
    );
  });

  it('forwards the model filter upstream unchanged and caches per model', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );
    const model = 'applications/hash/Daily%20plan__0.0.1';

    await service.listScheduledTasks('user-1', 'token', { model });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/?model=applications%2Fhash%2FDaily%2520plan__0.0.1&order_by=next_run_time&order_dir=asc',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(cacheManager.set).toHaveBeenCalledWith(
      'scheduled-tasks:list:user-1:0::0::firstToRun:applications%2Fhash%2FDaily%2520plan__0.0.1',
      expect.anything(),
      30_000,
    );
  });

  it('does not send an upstream model param when model is empty', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token', { model: '' });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/?order_by=next_run_time&order_dir=asc',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('percent-encodes a search value containing a colon in the cache key', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token', {
      search: 'a:b',
    });

    expect(cacheManager.set).toHaveBeenCalledWith(
      'scheduled-tasks:list:user-1:0::0:a%3Ab:firstToRun',
      expect.anything(),
      30_000,
    );
  });

  it('does not send an upstream name param when search is empty', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token', { search: '' });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/?order_by=next_run_time&order_dir=asc',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it.each([
    ['firstToRun', 'next_run_time', 'asc'],
    ['lastToRun', 'next_run_time', 'desc'],
    ['newest', 'created_at', 'desc'],
    ['nameAZ', 'name', 'asc'],
  ] as const)(
    'maps sort=%s to order_by=%s&order_dir=%s upstream',
    async (sort, orderBy, orderDir) => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ results: [] }),
      });
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await service.listScheduledTasks('user-1', 'token', {
        sort: sort as never,
      });

      expect(fetchMock).toHaveBeenCalledWith(
        `http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/?order_by=${orderBy}&order_dir=${orderDir}`,
        expect.objectContaining({ method: 'GET' }),
      );
    },
  );

  it('defaults to the firstToRun mapping when sort is omitted', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token');

    expect(fetchMock).toHaveBeenCalledWith(
      'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/?order_by=next_run_time&order_dir=asc',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('caches different sort values under different cache keys', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token', {
      sort: 'nameAZ' as never,
    });
    await service.listScheduledTasks('user-1', 'token', {
      sort: 'newest' as never,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(cacheManager.set).toHaveBeenCalledWith(
      'scheduled-tasks:list:user-1:0::0::nameAZ',
      expect.anything(),
      30_000,
    );
    expect(cacheManager.set).toHaveBeenCalledWith(
      'scheduled-tasks:list:user-1:0::0::newest',
      expect.anything(),
      30_000,
    );
  });

  it('bypasses a differently-parameterized cached variant for the same user', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token', { search: 'daily' });
    await service.listScheduledTasks('user-1', 'token', { search: 'weekly' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reuses the cached response for an identical query within the TTL', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token', { search: 'daily' });
    await service.listScheduledTasks('user-1', 'token', { search: 'daily' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('resolves items from the paginated {results} envelope the live DIAL Scheduler returns', async () => {
    const debugSpy = vi
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          count: 1,
          limit: 20,
          offset: 0,
          results: [
            {
              id: 'sched_123',
              display_name: 'Daily summary',
              trigger: { date: '2026-07-24T09:00:00.000Z' },
              next_run_time: '2026-07-28T12:00:00.000Z',
              created_at: '2026-07-23T21:27:07.000Z',
            },
          ],
          next: null,
          previous: null,
        }),
    });
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    const result = await service.listScheduledTasks('user-1', 'token');

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: 'sched_123',
      displayName: 'Daily summary',
      nextRunTime: '2026-07-28T12:00:00.000Z',
      createdAt: '2026-07-23T21:27:07.000Z',
    });
    expect(result).toMatchObject({
      count: 1,
      limit: 20,
      offset: 0,
      next: null,
      previous: null,
    });
    expect(
      debugSpy.mock.calls.map(([message]) => String(message)).join('\n'),
    ).not.toContain('Daily summary');
  });

  it('invalidates the list cache after a successful create', async () => {
    const debugSpy = vi
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 'sched_123',
          display_name: 'Daily summary',
          trigger: { date: '2026-07-24T09:00:00.000Z' },
        }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.createScheduledTask('user-1', 'token', {
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Summarize my inbox',
    });

    expect(cacheManager.set).toHaveBeenCalledWith(
      'scheduled-tasks:list-epoch:user-1',
      1,
      24 * 60 * 60 * 1000,
    );
    expect(
      debugSpy.mock.calls.map(([message]) => String(message)).join('\n'),
    ).not.toContain('Summarize my inbox');

    const [, requestInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sentBody = JSON.parse(requestInit.body as string);
    expect(sentBody.service_id).toBe('my-oauth-service');
    expect(sentBody.properties).toMatchObject({
      create_conversation: true,
      dial: { budget: null, create_conversation: true },
      extra_headers: {},
      retry: null,
      timeout: null,
      payload: { stream: true },
    });
    expect(sentBody.properties).not.toHaveProperty('stream');
    expect(sentBody.properties).not.toHaveProperty('url');
  });

  describe('task budget and re-pause', () => {
    const taskBody = {
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Summarize my inbox',
    };
    const ACTIVE_RUN_TIME = '2026-07-24T09:00:00.000Z';
    const baseSchedule = {
      id: 'sched_123',
      display_name: 'Daily summary',
      trigger: taskBody.trigger,
      next_run_time: ACTIVE_RUN_TIME,
      properties: {
        extra_headers: {},
        payload: {
          model: taskBody.model,
          messages: [{ role: 'user', content: taskBody.prompt }],
        },
      },
    };
    const cronTrigger = { cron: { fields: { minute: '0' } } };
    const ok = (body: unknown) => ({
      ok: true,
      json: () => Promise.resolve(body),
    });

    const makeService = ({
      stored = {},
      runs = [],
      pauseFails = false,
      userBudgets = makeUserBudgets(
        ['PRJ/team-a', 'PRJ/team-b', 'ORG/personal'],
        'ORG/personal',
      ),
    }: {
      stored?: Record<string, unknown>;
      runs?: Record<string, unknown>[];
      pauseFails?: boolean;
      userBudgets?: ReturnType<typeof makeUserBudgets>;
    } = {}) => {
      const schedule = { ...baseSchedule, ...stored };
      fetchMock.mockImplementation((url: string, init: RequestInit) => {
        if (url.includes('/runs?'))
          return Promise.resolve(ok({ results: runs }));
        if (url.endsWith('/pause')) {
          return Promise.resolve(
            pauseFails
              ? { ok: false, status: 502, json: () => Promise.resolve({}) }
              : ok({}),
          );
        }
        if (init.method === 'GET') return Promise.resolve(ok(schedule));
        return Promise.resolve(
          ok({ ...schedule, next_run_time: ACTIVE_RUN_TIME }),
        );
      });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
        userBudgets,
      );
      return { service, userBudgets, cacheManager };
    };
    const sentCall = (method: string) => {
      const call = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit).method === method,
      ) as [string, RequestInit];
      return {
        body: JSON.parse(call[1].body as string),
        headers: call[1].headers as Record<string, string>,
      };
    };
    const pauseCalls = () =>
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/pause'));

    describe('create', () => {
      it('writes an explicit budget to dial and extra_headers and keeps the Scheduler call free of the header', async () => {
        const { service } = makeService();

        await service.createScheduledTask('user-1', 'token', {
          ...taskBody,
          properties: { dial: { budget: 'PRJ/team-a' } },
        });

        const { body, headers } = sentCall('POST');
        expect(body.properties.dial).toEqual({
          budget: 'PRJ/team-a',
          create_conversation: true,
        });
        expect(body.properties.create_conversation).toBe(true);
        expect(body.properties.extra_headers).toEqual({
          'X-DIAL-BUDGET': 'PRJ/team-a',
        });
        expect(body).not.toHaveProperty('metadata');
        expect(headers).not.toHaveProperty('X-DIAL-BUDGET');
      });

      it.each([
        ['omits budget', taskBody],
        [
          'has budget null',
          { ...taskBody, properties: { dial: { budget: null } } },
        ],
      ])(
        'writes Default without a header or a Core read when the body %s',
        async (_name, createBody) => {
          const { service, userBudgets } = makeService();

          await service.createScheduledTask('user-1', 'token', createBody);

          const { body } = sentCall('POST');
          expect(body.properties.dial).toEqual({
            budget: null,
            create_conversation: true,
          });
          expect(body.properties.extra_headers).toEqual({});
          expect(body).not.toHaveProperty('metadata');
          expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
        },
      );

      it('creates a Default task while DIAL Core budgets are unreachable', async () => {
        const userBudgets = makeUserBudgets();
        userBudgets.getUserBudgets.mockRejectedValue(
          new BadGatewayException('DIAL Core returned an error response'),
        );
        const { service } = makeService({ userBudgets });

        await service.createScheduledTask('user-1', 'token', taskBody);

        expect(sentCall('POST').body.properties.dial.budget).toBeNull();
      });

      it('refuses a budget the caller does not hold before any Scheduler call', async () => {
        const { service, cacheManager } = makeService();

        await expect(
          service.createScheduledTask('user-1', 'token', {
            ...taskBody,
            properties: { dial: { budget: 'PRJ/other' } },
          }),
        ).rejects.toMatchObject({
          response: {
            code: UserBudgetErrorCode.BudgetNotHeld,
            field: 'properties.dial.budget',
          },
        });

        expect(fetchMock).not.toHaveBeenCalled();
        expect(cacheManager.set).not.toHaveBeenCalled();
      });

      it('does not write the schedule when the DIAL Core budget read fails for an explicit budget', async () => {
        const userBudgets = makeUserBudgets();
        userBudgets.getUserBudgets.mockRejectedValue(
          new BadGatewayException('DIAL Core returned an error response'),
        );
        const { service } = makeService({ userBudgets });

        await expect(
          service.createScheduledTask('user-1', 'token', {
            ...taskBody,
            properties: { dial: { budget: 'PRJ/team-a' } },
          }),
        ).rejects.toBeInstanceOf(BadGatewayException);

        expect(fetchMock).not.toHaveBeenCalled();
      });
    });

    describe('update budget', () => {
      const storedExplicit = (budget: string) => ({
        metadata: { other: 'x' },
        properties: {
          ...baseSchedule.properties,
          dial: { budget, create_conversation: true },
          extra_headers: { 'X-DIAL-BUDGET': budget },
        },
      });

      it('writes the body budget to dial and extra_headers and carries metadata over', async () => {
        const { service } = makeService({
          stored: storedExplicit('ORG/personal'),
        });

        await service.updateScheduledTask('user-1', 'token', 'sched_123', {
          ...taskBody,
          properties: { dial: { budget: 'PRJ/team-b' } },
        });

        const { body, headers } = sentCall('PUT');
        expect(body.properties.dial.budget).toBe('PRJ/team-b');
        expect(body.properties.extra_headers).toEqual({
          'X-DIAL-BUDGET': 'PRJ/team-b',
        });
        expect(body.metadata).toEqual({ other: 'x' });
        expect(headers).not.toHaveProperty('X-DIAL-BUDGET');
      });

      it('keeps the other stored dial keys and the non-budget headers when the budget changes', async () => {
        const { service } = makeService({
          stored: {
            properties: {
              ...baseSchedule.properties,
              dial: {
                budget: 'ORG/personal',
                create_conversation: true,
                future_key: 'kept',
              },
              extra_headers: {
                'X-DIAL-BUDGET': 'ORG/personal',
                'X-Other': 'y',
              },
            },
          },
        });

        await service.updateScheduledTask('user-1', 'token', 'sched_123', {
          ...taskBody,
          properties: { dial: { budget: 'PRJ/team-b' } },
        });

        const { properties } = sentCall('PUT').body;
        expect(properties.dial).toEqual({
          budget: 'PRJ/team-b',
          create_conversation: true,
          future_key: 'kept',
        });
        expect(properties.extra_headers).toEqual({
          'X-Other': 'y',
          'X-DIAL-BUDGET': 'PRJ/team-b',
        });
      });

      it('moves an explicit task to Default and removes the header when the body budget is null', async () => {
        const { service, userBudgets } = makeService({
          stored: storedExplicit('PRJ/team-a'),
        });

        await service.updateScheduledTask('user-1', 'token', 'sched_123', {
          ...taskBody,
          properties: { dial: { budget: null } },
        });

        const { body } = sentCall('PUT');
        expect(body.properties.dial.budget).toBeNull();
        expect(body.properties.extra_headers).toEqual({});
        expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
      });

      it.each([
        ['properties', undefined],
        ['properties.dial', {}],
      ])(
        'keeps the stored dial budget and reads no DIAL Core budgets when the body omits %s',
        async (_omitted, properties) => {
          const { service, userBudgets } = makeService({
            stored: storedExplicit('PRJ/team-a'),
          });

          await service.updateScheduledTask('user-1', 'token', 'sched_123', {
            ...taskBody,
            properties,
          });

          const { body } = sentCall('PUT');
          expect(body.properties.dial.budget).toBe('PRJ/team-a');
          expect(body.properties.extra_headers).toEqual({
            'X-DIAL-BUDGET': 'PRJ/team-a',
          });
          expect(body.metadata).toEqual({ other: 'x' });
          expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
        },
      );

      it('keeps a stored Default task on Default when the body omits budget', async () => {
        const { service } = makeService({
          stored: {
            properties: {
              ...baseSchedule.properties,
              dial: { budget: null, create_conversation: true },
            },
          },
        });

        await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          taskBody,
        );

        const { body } = sentCall('PUT');
        expect(body.properties.dial.budget).toBeNull();
        expect(body.properties.extra_headers).toEqual({});
      });

      it.each(['X-DIAL-BUDGET', 'x-dial-budget'])(
        'copies a legacy header stored as %s into dial.budget and keeps the header',
        async (storedName) => {
          const { service, userBudgets } = makeService({
            stored: {
              metadata: { other: 'x' },
              properties: {
                ...baseSchedule.properties,
                extra_headers: { [storedName]: 'PRJ/team-a' },
              },
            },
          });

          await service.updateScheduledTask(
            'user-1',
            'token',
            'sched_123',
            taskBody,
          );

          const { body } = sentCall('PUT');
          expect(body.properties.dial).toEqual({
            budget: 'PRJ/team-a',
            create_conversation: true,
          });
          expect(body.properties.extra_headers).toEqual({
            'X-DIAL-BUDGET': 'PRJ/team-a',
          });
          expect(body.metadata).toEqual({ other: 'x' });
          expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
        },
      );

      it('writes Default for a legacy task with neither dial nor a header', async () => {
        const { service } = makeService();

        await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          taskBody,
        );

        const { body } = sentCall('PUT');
        expect(body.properties.dial.budget).toBeNull();
        expect(body.properties.extra_headers).toEqual({});
        expect(body).not.toHaveProperty('metadata');
      });

      it('refuses a budget the caller does not hold without a Scheduler write', async () => {
        const { service } = makeService();

        await expect(
          service.updateScheduledTask('user-1', 'token', 'sched_123', {
            ...taskBody,
            properties: { dial: { budget: 'PRJ/other' } },
          }),
        ).rejects.toMatchObject({
          response: { code: UserBudgetErrorCode.BudgetNotHeld },
        });

        expect(
          fetchMock.mock.calls.every(([, init]) => init.method === 'GET'),
        ).toBe(true);
      });
    });

    describe('with the budgets flag off', () => {
      const FLAG_OFF = { isBudgetsEnabled: false };
      const flagOffWithHeader = (budgetHeader: string) => ({
        isBudgetsEnabled: false,
        budgetHeader,
      });
      const storedHeader = (budget: string) => ({
        metadata: { other: 'x' },
        properties: {
          ...baseSchedule.properties,
          extra_headers: { 'X-DIAL-BUDGET': budget },
        },
      });

      it('copies the request header into extra_headers on create and writes no dial, ignoring the body budget and reading no Core budgets', async () => {
        const { service, userBudgets } = makeService();

        await service.createScheduledTask(
          'user-1',
          'token',
          { ...taskBody, properties: { dial: { budget: 'ORG/personal' } } },
          '',
          flagOffWithHeader('PRJ/team-a'),
        );

        const { body, headers } = sentCall('POST');
        expect(body.properties).not.toHaveProperty('dial');
        expect(body.properties.create_conversation).toBe(true);
        expect(body.properties.extra_headers).toEqual({
          'X-DIAL-BUDGET': 'PRJ/team-a',
        });
        expect(headers).not.toHaveProperty('X-DIAL-BUDGET');
        expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
      });

      it('writes no header on create when the request carries none', async () => {
        const { service } = makeService();

        await service.createScheduledTask(
          'user-1',
          'token',
          taskBody,
          '',
          FLAG_OFF,
        );

        const { body } = sentCall('POST');
        expect(body.properties).not.toHaveProperty('dial');
        expect(body.properties.extra_headers).toEqual({});
      });

      it('replaces the stored header on update and carries metadata over', async () => {
        const { service } = makeService({
          stored: storedHeader('ORG/personal'),
        });

        await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          { ...taskBody, properties: { dial: { budget: 'PRJ/team-b' } } },
          '',
          flagOffWithHeader('PRJ/team-a'),
        );

        const { body } = sentCall('PUT');
        expect(body.properties).not.toHaveProperty('dial');
        expect(body.properties.extra_headers).toEqual({
          'X-DIAL-BUDGET': 'PRJ/team-a',
        });
        expect(body.metadata).toEqual({ other: 'x' });
      });

      it.each(['X-DIAL-BUDGET', 'x-dial-budget'])(
        'keeps the stored %s header on update without the request header',
        async (name) => {
          const { service, userBudgets } = makeService({
            stored: {
              properties: {
                ...baseSchedule.properties,
                extra_headers: { [name]: 'PRJ/team-a' },
              },
            },
          });

          await service.updateScheduledTask(
            'user-1',
            'token',
            'sched_123',
            taskBody,
            '',
            FLAG_OFF,
          );

          const { body } = sentCall('PUT');
          expect(body.properties).not.toHaveProperty('dial');
          expect(body.properties.extra_headers).toEqual({
            'X-DIAL-BUDGET': 'PRJ/team-a',
          });
          expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
        },
      );

      it('keeps a task that holds no budget on no header', async () => {
        const { service } = makeService();

        await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          taskBody,
          '',
          FLAG_OFF,
        );

        expect(sentCall('PUT').body.properties.extra_headers).toEqual({});
      });

      it('keeps a paused recurring task paused', async () => {
        const { service } = makeService({
          stored: { trigger: cronTrigger, next_run_time: null },
        });

        const updated = await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          { ...taskBody, trigger: cronTrigger },
          '',
          FLAG_OFF,
        );

        const methods = fetchMock.mock.calls.map(
          ([url, init]) => `${init.method} ${String(url).split('/').at(-1)}`,
        );
        expect(methods).toEqual([
          'GET sched_123',
          'PUT sched_123',
          'POST pause',
        ]);
        expect(updated).toMatchObject({ isActive: false });
      });
    });

    describe('re-pause after update', () => {
      it('keeps a paused recurring task paused', async () => {
        const { service } = makeService({
          stored: { trigger: cronTrigger, next_run_time: null },
        });

        const updated = await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          { ...taskBody, trigger: cronTrigger },
        );

        const methods = fetchMock.mock.calls.map(
          ([url, init]) => `${init.method} ${String(url).split('/').at(-1)}`,
        );
        expect(methods).toEqual([
          'GET sched_123',
          'PUT sched_123',
          'POST pause',
        ]);
        expect(updated).toMatchObject({ isActive: false });
        expect(updated.nextRunTime).toBeUndefined();
        expect(updated.repauseFailed).toBeUndefined();
      });

      it('keeps a paused pending one-time task paused', async () => {
        const { service } = makeService({
          stored: { next_run_time: null },
          runs: [],
        });

        const updated = await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          taskBody,
        );

        expect(pauseCalls()).toHaveLength(1);
        expect(updated.isActive).toBe(false);
      });

      it('does not pause a recurring task whose activity window has closed', async () => {
        const { service } = makeService({
          stored: {
            trigger: {
              cron: {
                fields: { minute: '0' },
                end_date: '2020-01-01T00:00:00Z',
              },
            },
            next_run_time: null,
          },
        });

        await service.updateScheduledTask('user-1', 'token', 'sched_123', {
          ...taskBody,
          trigger: cronTrigger,
        });

        expect(pauseCalls()).toHaveLength(0);
      });

      it('does not pause a fired one-time task and activates it', async () => {
        const { service } = makeService({
          stored: { next_run_time: null },
          runs: [
            {
              id: 'run_1',
              status: 'success',
              start_time: '2026-07-24T09:00:00Z',
              end_time: '2026-07-24T09:00:05Z',
            },
          ],
        });

        const updated = await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          taskBody,
        );

        expect(pauseCalls()).toHaveLength(0);
        expect(updated.isActive).toBe(true);
      });

      it('does not pause an active task and makes no runs call', async () => {
        const { service } = makeService();

        const updated = await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          taskBody,
        );

        expect(pauseCalls()).toHaveLength(0);
        expect(
          fetchMock.mock.calls.some(([url]) => String(url).includes('/runs?')),
        ).toBe(false);
        expect(updated.isActive).toBe(true);
      });

      it('answers 200 with isActive true and repauseFailed when the pause fails, and still invalidates the list cache', async () => {
        const warnSpy = vi
          .spyOn(Logger.prototype, 'warn')
          .mockImplementation(() => undefined);
        const { service, cacheManager } = makeService({
          stored: { trigger: cronTrigger, next_run_time: null },
          pauseFails: true,
        });

        const updated = await service.updateScheduledTask(
          'user-1',
          'token',
          'sched_123',
          { ...taskBody, trigger: cronTrigger },
        );

        expect(updated).toMatchObject({ isActive: true, repauseFailed: true });
        expect(cacheManager.set).toHaveBeenCalledWith(
          'scheduled-tasks:list-epoch:user-1',
          1,
          24 * 60 * 60 * 1000,
        );
        expect(warnSpy).toHaveBeenCalled();
      });
    });
  });

  it('throws ServiceUnavailableException on create when SCHEDULER_SERVICE_ID is unset', async () => {
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app', 10_000, '') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await expect(
      service.createScheduledTask('user-1', 'token', {
        displayName: 'Daily summary',
        trigger: { date: '2026-07-24T09:00:00.000Z' },
        model: 'gpt-4.1-mini-2025-04-14',
        prompt: 'Summarize my inbox',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws ServiceUnavailableException on update when SCHEDULER_SERVICE_ID is unset', async () => {
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app', 10_000, '') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await expect(
      service.updateScheduledTask('user-1', 'token', 'sched_123', {
        displayName: 'Daily summary',
        trigger: { date: '2026-07-24T09:00:00.000Z' },
        model: 'gpt-4.1-mini-2025-04-14',
        prompt: 'Summarize my inbox',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is unaffected by a missing SCHEDULER_SERVICE_ID on list and get', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          id: 'sched_123',
          display_name: 'Daily summary',
          trigger: { date: '2026-07-24T09:00:00.000Z' },
        }),
    });
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app', 10_000, '') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await expect(
      service.getScheduledTask('token', 'sched_123'),
    ).resolves.toMatchObject({ id: 'sched_123' });
    await expect(
      service.listScheduledTasks('user-1', 'token'),
    ).resolves.toBeDefined();
  });

  it('invalidating the list cache makes a previously cached list variant unreachable', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ results: [] }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await service.listScheduledTasks('user-1', 'token');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await service.createScheduledTask('user-1', 'token', {
      displayName: 'Daily summary',
      trigger: { date: '2026-07-24T09:00:00.000Z' },
      model: 'gpt-4.1-mini-2025-04-14',
      prompt: 'Summarize my inbox',
    });

    await service.listScheduledTasks('user-1', 'token');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not invalidate the list cache when update fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 404,
      json: () => Promise.resolve({ message: 'not found' }),
    });
    const cacheManager = makeCacheManager();
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app') as never,
      cacheManager as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    await expect(
      service.updateScheduledTask('user-1', 'token', 'sched_missing', {
        displayName: 'Daily summary',
        trigger: { date: '2026-07-24T09:00:00.000Z' },
        model: 'gpt-4.1-mini-2025-04-14',
        prompt: 'Summarize my inbox',
      }),
    ).rejects.toThrow();

    expect(cacheManager.set).not.toHaveBeenCalledWith(
      'scheduled-tasks:list-epoch:user-1',
      expect.anything(),
      expect.anything(),
    );
  });

  describe('startScheduledTask', () => {
    it('checks consent, then posts once to the saved schedule run endpoint without a body or list invalidation', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 202,
        json: () =>
          Promise.resolve({
            id: 'run_123',
            status: 'in_progress',
            start_time: '2026-09-30T09:00:00Z',
            end_time: null,
          }),
      });
      const externalServices = makeExternalServices();
      const cache = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cache as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent(externalServices),
      );

      await expect(
        service.startScheduledTask('token', 'sched_123'),
      ).resolves.toMatchObject({
        id: 'run_123',
        status: ScheduledTaskRunStatus.InProgress,
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/sched_123/run',
        expect.objectContaining({
          method: 'POST',
          body: undefined,
          headers: expect.objectContaining({ Authorization: 'Bearer token' }),
        }),
      );
      expect(externalServices.getExternalService).toHaveBeenCalledWith(
        'token',
        'scheduler-app',
        'my-oauth-service',
        undefined,
      );
      expect(cache.del).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('rejects with AdminConsentRequired without calling DIAL Scheduler when consent is revoked', async () => {
      const externalServices = makeExternalServices({
        authenticationType: 'DIAL_NATIVE',
        appLevelAuthStatus: 'SIGNED_OUT',
      });
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent(externalServices),
      );

      const error = await service
        .startScheduledTask('token', 'sched_123')
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        statusCode: 403,
        code: ScheduledTaskErrorCode.AdminConsentRequired,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([404, 409, 429, 502])(
      'preserves upstream %i failures without retrying the POST',
      async (status) => {
        fetchMock.mockResolvedValue({
          ok: false,
          status,
          json: () =>
            Promise.resolve({ message: 'Scheduler rejected request' }),
        });
        const service = createScheduledTasksService(
          makeDialClient(fetchMock),
          makeConfigService('scheduler-app') as never,
          makeCacheManager() as never,
          { resolveDeploymentItem: vi.fn() } as never,
          makeSchedulerConsent() as never,
        );

        await expect(
          service.startScheduledTask('token', 'sched_123'),
        ).rejects.toMatchObject({ status });
        expect(fetchMock).toHaveBeenCalledTimes(1);
      },
    );

    it('returns 503 before making a request when the scheduler is not configured', async () => {
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService(undefined) as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.startScheduledTask('token', 'sched_123'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('pauseScheduledTask / resumeScheduledTask', () => {
    it('pause calls the exact upstream pause URL with the bearer token, then refreshes via getScheduledTask', async () => {
      fetchMock
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 'sched_123',
              display_name: 'Daily summary',
              trigger_type: 'cron',
              next_run_time: null,
            }),
        });
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      const result = await service.pauseScheduledTask(
        'user-1',
        'token',
        'sched_123',
      );

      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/sched_123/pause',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ Authorization: 'Bearer token' }),
        }),
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/sched_123',
        expect.objectContaining({ method: 'GET' }),
      );
      expect(result.isActive).toBe(false);
    });

    it('resume calls the exact upstream resume URL and returns isActive true with the recalculated nextRunTime', async () => {
      fetchMock
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 'sched_123',
              display_name: 'Daily summary',
              trigger_type: 'cron',
              next_run_time: '2026-07-28T12:00:00.000Z',
            }),
        });
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      const result = await service.resumeScheduledTask(
        'user-1',
        'token',
        'sched_123',
      );

      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/sched_123/resume',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(result.isActive).toBe(true);
      expect(result.nextRunTime).toBe('2026-07-28T12:00:00.000Z');
    });

    it('invalidates the list cache only after a successful pause', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({ id: 'sched_123', display_name: 'Daily summary' }),
      });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await service.pauseScheduledTask('user-1', 'token', 'sched_123');

      expect(cacheManager.set).toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        1,
        24 * 60 * 60 * 1000,
      );
    });

    it('does not invalidate the list cache when the pause action itself fails', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: () => Promise.resolve({ message: 'not found' }),
      });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.pauseScheduledTask('user-1', 'token', 'sched_missing'),
      ).rejects.toThrow();

      expect(cacheManager.set).not.toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        expect.anything(),
        expect.anything(),
      );
    });

    it('does not invalidate the list cache when the resume action itself fails', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 502,
        json: () => Promise.resolve({ message: 'upstream error' }),
      });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.resumeScheduledTask('user-1', 'token', 'sched_123'),
      ).rejects.toThrow();

      expect(cacheManager.set).not.toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        expect.anything(),
        expect.anything(),
      );
    });

    it('still returns 200 with the requested isActive and still invalidates the cache when the post-mutation refresh fails', async () => {
      const debugSpy = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      fetchMock
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) })
        .mockResolvedValueOnce({
          ok: false,
          status: 502,
          json: () => Promise.resolve({ message: 'upstream error' }),
        });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      const result = await service.resumeScheduledTask(
        'user-1',
        'token',
        'sched_123',
      );

      expect(result.isActive).toBe(true);
      expect(cacheManager.set).toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        1,
        24 * 60 * 60 * 1000,
      );
      debugSpy.mockRestore();
    });

    it('throws ServiceUnavailableException on pause/resume when SCHEDULER_APP_ID is unset', async () => {
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService(undefined) as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.pauseScheduledTask('user-1', 'token', 'sched_123'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        service.resumeScheduledTask('user-1', 'token', 'sched_123'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('deleteScheduledTask', () => {
    it('calls the exact upstream DELETE URL with no body and invalidates the list cache', async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 204 });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await service.deleteScheduledTask('user-1', 'token', 'sched_123');

      expect(fetchMock).toHaveBeenCalledWith(
        'http://dial-core/v1/deployments/applications/scheduler-app/route/v1/schedules/sched_123',
        expect.objectContaining({
          method: 'DELETE',
          body: undefined,
          headers: expect.objectContaining({ Authorization: 'Bearer token' }),
        }),
      );
      expect(cacheManager.set).toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        1,
        24 * 60 * 60 * 1000,
      );
    });

    it('does not attempt to parse a JSON body from the 204 response', async () => {
      const jsonSpy = vi.fn();
      fetchMock.mockResolvedValue({ ok: true, status: 204, json: jsonSpy });
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.deleteScheduledTask('user-1', 'token', 'sched_123'),
      ).resolves.toBeUndefined();
      expect(jsonSpy).not.toHaveBeenCalled();
    });

    it('propagates a 404 as NotFoundException and does not invalidate the list cache', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 404,
        json: () => Promise.resolve('schedule not found'),
      });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.deleteScheduledTask('user-1', 'token', 'sched_missing'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(cacheManager.set).not.toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        expect.anything(),
        expect.anything(),
      );
    });

    it('propagates a 409 as ConflictException and does not invalidate the list cache', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 409,
        json: () => Promise.resolve('schedule already deleted'),
      });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.deleteScheduledTask('user-1', 'token', 'sched_123'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(cacheManager.set).not.toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        expect.anything(),
        expect.anything(),
      );
    });

    it('propagates a 502 as BadGatewayException and does not invalidate the list cache', async () => {
      fetchMock.mockResolvedValue({
        ok: false,
        status: 502,
        json: () => Promise.resolve('could not unregister job'),
      });
      const cacheManager = makeCacheManager();
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        cacheManager as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.deleteScheduledTask('user-1', 'token', 'sched_123'),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(cacheManager.set).not.toHaveBeenCalledWith(
        'scheduled-tasks:list-epoch:user-1',
        expect.anything(),
        expect.anything(),
      );
    });

    it('maps a network/timeout error to ServiceUnavailableException', async () => {
      fetchMock.mockRejectedValue(new Error('network down'));
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.deleteScheduledTask('user-1', 'token', 'sched_123'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });

    it('throws ServiceUnavailableException when SCHEDULER_APP_ID is unset', async () => {
      const service = createScheduledTasksService(
        makeDialClient(fetchMock),
        makeConfigService(undefined) as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
      );

      await expect(
        service.deleteScheduledTask('user-1', 'token', 'sched_123'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('aborts when reading a successful response body exceeds the timeout', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, options: RequestInit | undefined) =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            new Promise((_resolve, reject) => {
              options?.signal?.addEventListener('abort', () => {
                const error = new Error('aborted');
                error.name = 'AbortError';
                reject(error);
              });
            }),
        }),
    );
    const service = createScheduledTasksService(
      makeDialClient(fetchMock),
      makeConfigService('scheduler-app', 25) as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
    );

    const request = service
      .getScheduledTask('token', 'sched_123')
      .catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(25);

    await expect(request).resolves.toBeInstanceOf(ServiceUnavailableException);
  });
});
