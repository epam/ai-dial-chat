import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureGuard } from '../../app-config/feature-flags/feature.guard';
import type { HttpRequest } from '../../http';
import { ScheduledTasksController } from '../scheduled-tasks.controller';
import { ScheduledTasksService } from '../scheduled-tasks.service';
import {
  createScheduledTasksService,
  makeCacheManager,
  makeConfigService,
  makeDialClient,
  makeSchedulerConsent,
} from './scheduled-tasks.fixtures';

const TASK = {
  displayName: 'Daily summary',
  trigger: { date: '2026-07-24T09:00:00.000Z' },
  model: 'gpt-4.1-mini-2025-04-14',
  prompt: 'Summarize my inbox',
};

describe('scheduled task routes — X-DIAL-BUDGET (integration)', () => {
  let app: INestApplication;
  const fetchCore = vi.fn();

  beforeEach(async () => {
    fetchCore.mockReset().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            id: 'sched_123',
            display_name: TASK.displayName,
            trigger: TASK.trigger,
            properties: {
              payload: {
                model: TASK.model,
                messages: [{ role: 'user', content: TASK.prompt }],
              },
            },
          }),
      }),
    );
    const service = createScheduledTasksService(
      makeDialClient(fetchCore),
      makeConfigService('scheduler-app') as never,
      makeCacheManager() as never,
      { resolveDeploymentItem: vi.fn() } as never,
      makeSchedulerConsent() as never,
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
  });

  afterEach(async () => app.close());

  const upstreamBody = (method: string) => {
    const call = fetchCore.mock.calls.find(
      ([, init]) => (init as RequestInit).method === method,
    ) as [string, RequestInit];
    return {
      body: JSON.parse(call[1].body as string),
      headers: call[1].headers as Record<string, string>,
    };
  };

  it('stores a valid budget in extra_headers on create, with no header on the Scheduler call', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .set('X-DIAL-BUDGET', 'PRJ/team-a')
      .send(TASK)
      .expect(201);

    const { body, headers } = upstreamBody('POST');
    expect(body.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-a',
    });
    expect(headers).not.toHaveProperty('X-DIAL-BUDGET');
  });

  it('stores an empty extra_headers on create without a budget', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/scheduled-tasks')
      .send(TASK)
      .expect(201);

    expect(upstreamBody('POST').body.properties.extra_headers).toEqual({});
  });

  it('refreshes the snapshot on update', async () => {
    await request(app.getHttpServer())
      .put('/api/v1/scheduled-tasks/sched_123')
      .set('X-DIAL-BUDGET', 'PRJ/team-b')
      .send(TASK)
      .expect(200);

    expect(upstreamBody('PUT').body.properties.extra_headers).toEqual({
      'X-DIAL-BUDGET': 'PRJ/team-b',
    });
  });

  it.each([
    ['create', 'post', '/api/v1/scheduled-tasks'],
    ['update', 'put', '/api/v1/scheduled-tasks/sched_123'],
  ] as const)(
    'returns 400 on %s for a malformed budget before any upstream call',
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
