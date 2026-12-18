import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureGuard } from '../../app-config/feature-flags/feature.guard';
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
  let app: INestApplication;
  const fetchCore = vi.fn();
  const userBudgets = makeUserBudgets(
    ['PRJ/team-a', 'PRJ/team-b', 'ORG/personal'],
    'ORG/personal',
  );

  beforeEach(async () => {
    userBudgets.getUserBudgets.mockClear();
    fetchCore.mockReset().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(STORED_SCHEDULE),
      }),
    );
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
      providers: [{ provide: ScheduledTasksService, useValue: service }],
    })
      .overrideGuard(FeatureGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.user = {
        sub: 'user-1',
        at: 'test-token',
        bucket: 'bucket',
      } as unknown as Request['user'];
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
      .send({ ...TASK, budget: 'PRJ/team-a' })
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
      .send({ ...TASK, budget: null })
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
      .send({ ...TASK, budget: 'PRJ/team-b' })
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
          .send({ ...TASK, budget })
          .expect(400);
      }

      expect(fetchCore).not.toHaveBeenCalled();
      expect(userBudgets.getUserBudgets).not.toHaveBeenCalled();
    },
  );

  it('returns 400 scheduledTaskBudgetNotHeld on create for a budget the caller does not hold', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .send({ ...TASK, budget: 'PRJ/other' })
      .expect(400);

    expect(response.body).toMatchObject({
      code: 'scheduledTaskBudgetNotHeld',
      field: 'budget',
    });
    expect(fetchCore).not.toHaveBeenCalled();
  });
});
