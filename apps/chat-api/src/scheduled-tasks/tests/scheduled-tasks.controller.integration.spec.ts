import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { FeatureGuard } from '../../app-config/feature-flags/feature.guard';
import { UserRolesService } from '../../auth/user-roles.service';
import type { HttpRequest } from '../../http';
import { ScheduledTaskBudgetsGate } from '../scheduled-task-budgets.gate';
import { ScheduledTasksController } from '../scheduled-tasks.controller';
import { ScheduledTasksService } from '../scheduled-tasks.service';
import {
  createScheduledTasksService,
  makeCacheManager,
  makeConfigService,
  makeDialClient,
  makeSchedulerConsent,
  makeUserBudgets,
} from './scheduled-tasks.fixtures';

const TASK = {
  displayName: 'Daily summary',
  trigger: { date: '2026-07-24T09:00:00.000Z' },
  model: 'gpt-4.1-mini-2025-04-14',
  prompt: 'Summarize my inbox',
};

const STORED_SCHEDULE = {
  id: 'sched_123',
  display_name: TASK.displayName,
  trigger: TASK.trigger,
  next_run_time: TASK.trigger.date,
  metadata: { other: 'x' },
  properties: {
    extra_headers: { 'X-DIAL-BUDGET': 'PRJ/team-a' },
    payload: {
      model: TASK.model,
      messages: [{ role: 'user', content: TASK.prompt }],
    },
  },
};

describe('scheduled task routes: task budget (integration)', () => {
  const isBudgetsFlagOn = vi.fn();
  let app: INestApplication;
  const fetchCore = vi.fn();
  const userBudgets = makeUserBudgets(
    ['PRJ/team-a', 'PRJ/team-b', 'ORG/personal'],
    'ORG/personal',
  );

  const buildApp = async (isFlagOn: boolean): Promise<void> => {
    isBudgetsFlagOn.mockResolvedValue(isFlagOn);
    const service = createScheduledTasksService(
      makeDialClient(fetchCore),
      makeConfigService('scheduler-app') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
      userBudgets,
    );
    const module = await Test.createTestingModule({
      controllers: [ScheduledTasksController],
      providers: [
        { provide: ScheduledTasksService, useValue: service },
        ScheduledTaskBudgetsGate,
        {
          provide: FeatureFlagsService,
          useValue: { isEnabled: isBudgetsFlagOn },
        },
        { provide: UserRolesService, useValue: { getRoles: () => [] } },
      ],
    })
      .overrideGuard(FeatureGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    app.use((req: HttpRequest, _res: Response, next: NextFunction) => {
      req.user = {
        sub: 'user-1',
        at: 'test-token',
        bucket: 'bucket',
      } as unknown as HttpRequest['user'];
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  };

  beforeEach(async () => {
    userBudgets.getUserBudgets.mockClear();
    fetchCore.mockReset().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(STORED_SCHEDULE),
      }),
    );
    await buildApp(true);
  });

  afterEach(async () => app.close());

  const upstreamCall = (method: string) => {
    const call = fetchCore.mock.calls.find(
      ([, init]) => (init as RequestInit).method === method,
    ) as [string, RequestInit];
    return {
      body: JSON.parse(call[1].body as string),
      headers: call[1].headers as Record<string, string>,
    };
  };

  it('stores the body budget on create and ignores the request header', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .set('X-DIAL-BUDGET', 'ORG/personal')
      .send({ ...TASK, properties: { dial: { budget: 'PRJ/team-a' } } })
      .expect(201);

    const { body, headers } = upstreamCall('POST');
    expect(body.properties.dial).toEqual({
      budget: 'PRJ/team-a',
      create_conversation: true,
    });
    expect(body.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
    expect(headers).not.toHaveProperty('X-DIAL-BUDGET');
    expect(userBudgets.getUserBudgets).toHaveBeenCalledWith('test-token');
  });

  it('does not reject a malformed request header on create or update', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .set('X-DIAL-BUDGET', 'a/b/c')
      .send(TASK)
      .expect(201);
    await request(app.getHttpServer())
      .put('/api/v1/scheduled-tasks/sched_123')
      .set('X-DIAL-BUDGET', 'a/b/c')
      .send(TASK)
      .expect(200);
  });

  it('writes Default on create for a null or omitted budget without reading DIAL Core budgets', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .send({ ...TASK, properties: { dial: { budget: null } } })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .send(TASK)
      .expect(201);

    const posts = fetchCore.mock.calls.filter(
      ([, init]) => (init as RequestInit).method === 'POST',
    );
    expect(posts).toHaveLength(2);
    posts.forEach(([, init]) => {
      const { properties } = JSON.parse((init as RequestInit).body as string);
      expect(properties.dial).toEqual({
        budget: null,
        create_conversation: true,
      });
      expect(properties.extra_headers).toEqual({});
    });
    expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
  });

  it('writes the body budget on update and carries the metadata over', async () => {
    await request(app.getHttpServer())
      .put('/api/v1/scheduled-tasks/sched_123')
      .set('X-DIAL-BUDGET', 'ORG/personal')
      .send({ ...TASK, properties: { dial: { budget: 'PRJ/team-b' } } })
      .expect(200);

    const { body } = upstreamCall('PUT');
    expect(body.properties.dial.budget).toBe('PRJ/team-b');
    expect(body.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-b',
    });
    expect(body.metadata).toEqual({ other: 'x' });
  });

  it('keeps the stored legacy budget on update without a body budget, ignoring the header and reading no DIAL Core budgets', async () => {
    await request(app.getHttpServer())
      .put('/api/v1/scheduled-tasks/sched_123')
      .set('X-DIAL-BUDGET', 'ORG/personal')
      .send(TASK)
      .expect(200);

    const { body } = upstreamCall('PUT');
    expect(body.properties.dial.budget).toBe('PRJ/team-a');
    expect(body.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
    expect(body.metadata).toEqual({ other: 'x' });
    expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
  });

  it.each([
    ['create', 'post', '/api/v1/scheduled-tasks'],
    ['update', 'put', '/api/v1/scheduled-tasks/sched_123'],
  ] as const)(
    'returns 400 on %s for a malformed body budget before any upstream call',
    async (_name, method, url) => {
      for (const budget of ['a/b/c', 7, '%/x', 'a'.repeat(257)]) {
        await request(app.getHttpServer())
          [method](url)
          .send({ ...TASK, properties: { dial: { budget } } })
          .expect(400);
      }

      expect(fetchCore).not.toHaveBeenCalled();
      expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['create', 'post', '/api/v1/scheduled-tasks'],
    ['update', 'put', '/api/v1/scheduled-tasks/sched_123'],
  ] as const)(
    'returns 400 on %s for a top-level budget or dial, or a properties.dial without budget, before any upstream call',
    async (_name, method, url) => {
      for (const extra of [
        { budget: 'PRJ/team-a' },
        { dial: { budget: 'PRJ/team-a' } },
        { properties: null },
        { properties: 'PRJ/team-a' },
        { properties: { dial: null } },
        { properties: { dial: {} } },
      ]) {
        await request(app.getHttpServer())
          [method](url)
          .send({ ...TASK, ...extra })
          .expect(400);
      }

      expect(fetchCore).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['without properties', {}],
    ['with properties but no dial', { properties: {} }],
  ])(
    'keeps and returns the stored budget under properties.dial on an update %s',
    async (_name, extra) => {
      const response = await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/sched_123')
        .send({ ...TASK, ...extra })
        .expect(200);

      expect(response.body.properties).toEqual({
        dial: { budget: 'PRJ/team-a' },
      });
      expect(response.body).not.toHaveProperty('dial');
      expect(response.body).not.toHaveProperty('budget');
    },
  );

  it('returns 400 budgetNotHeld on create for a budget the caller does not hold', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .send({ ...TASK, properties: { dial: { budget: 'PRJ/other' } } })
      .expect(400);

    expect(response.body).toMatchObject({
      code: 'budgetNotHeld',
      field: 'properties.dial.budget',
    });
    expect(fetchCore).not.toHaveBeenCalled();
  });

  describe('with features.scheduledTaskBudgetsEnabled off', () => {
    beforeEach(async () => {
      await app.close();
      await buildApp(false);
    });

    it('copies the request header into extra_headers on create and writes no properties.dial', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/scheduled-tasks')
        .set('X-DIAL-BUDGET', 'PRJ/team-a')
        .send({ ...TASK, properties: { dial: { budget: 'ORG/personal' } } })
        .expect(201);

      const { body, headers } = upstreamCall('POST');
      expect(body.properties).not.toHaveProperty('dial');
      expect(body.properties.create_conversation).toBe(true);
      expect(body.properties.extra_headers).toEqual({
        'X-DIAL-BUDGET': 'PRJ/team-a',
      });
      expect(headers).not.toHaveProperty('X-DIAL-BUDGET');
      expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
    });

    it('writes no header on create when the request carries none', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/scheduled-tasks')
        .send(TASK)
        .expect(201);

      const { body } = upstreamCall('POST');
      expect(body.properties).not.toHaveProperty('dial');
      expect(body.properties.extra_headers).toEqual({});
    });

    it('replaces the stored header on update and carries the metadata over', async () => {
      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/sched_123')
        .set('X-DIAL-BUDGET', 'PRJ/team-b')
        .send(TASK)
        .expect(200);

      const { body } = upstreamCall('PUT');
      expect(body.properties).not.toHaveProperty('dial');
      expect(body.properties.extra_headers).toEqual({
        'X-DIAL-BUDGET': 'PRJ/team-b',
      });
      expect(body.metadata).toEqual({ other: 'x' });
    });

    it('keeps the stored header on update without the request header', async () => {
      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/sched_123')
        .send({ ...TASK, properties: { dial: { budget: 'PRJ/team-b' } } })
        .expect(200);

      const { body } = upstreamCall('PUT');
      expect(body.properties).not.toHaveProperty('dial');
      expect(body.properties.extra_headers).toEqual({
        'X-DIAL-BUDGET': 'PRJ/team-a',
      });
      expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
    });

    it.each([
      ['create', 'post', '/api/v1/scheduled-tasks'],
      ['update', 'put', '/api/v1/scheduled-tasks/sched_123'],
    ] as const)(
      'returns 400 on %s for a malformed request header before any upstream call',
      async (_name, method, url) => {
        await request(app.getHttpServer())
          [method](url)
          .set('X-DIAL-BUDGET', 'a/b/c')
          .send(TASK)
          .expect(400);

        expect(fetchCore).not.toHaveBeenCalled();
      },
    );
  });
});
