import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeatureGuard } from '../../app-config/feature-flags/feature.guard';
import { ScheduledTasksController } from '../scheduled-tasks.controller';
import { ScheduledTasksService } from '../scheduled-tasks.service';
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

const USER = { sub: 'user-1', at: 'test-token', bucket: 'bucket' };

const SUMMARY = {
  defaultBudget: 'PRJ/team-a',
  effectiveDefaultBudget: 'PRJ/team-a',
  syncPending: false,
  taskCount: 6,
};
const LIST = {
  effectiveDefaultBudget: 'PRJ/team-a',
  tasks: [
    {
      id: 'sched_1',
      displayName: 'Daily summary',
      budget: 'PRJ/team-a',
      budgetFollowsDefault: true,
    },
  ],
};
const SAVED = {
  defaultBudget: 'PRJ/team-a',
  syncPending: false,
  updated: ['sched_2'],
  failed: [{ id: 'sched_9', code: 'signInRequired' }],
};

const buildApp = async ({
  service,
  isFeatureEnabled = true,
  isSignedIn = true,
}: {
  service: unknown;
  isFeatureEnabled?: boolean;
  isSignedIn?: boolean;
}): Promise<INestApplication> => {
  const module = await Test.createTestingModule({
    controllers: [ScheduledTasksController],
    providers: [{ provide: ScheduledTasksService, useValue: service }],
  })
    .overrideGuard(FeatureGuard)
    .useValue({ canActivate: () => isFeatureEnabled })
    .compile();
  const app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!isSignedIn) {
      res.status(401).json({ statusCode: 401, message: 'Unauthorized' });
      return;
    }
    req.user = USER as unknown as Request['user'];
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
  return app;
};

describe('scheduled task budget routes (integration)', () => {
  let app: INestApplication;
  const service = {
    getScheduledTaskBudgetSummary: vi.fn(),
    listScheduledTaskBudgets: vi.fn(),
    saveScheduledTaskBudgets: vi.fn(),
    getScheduledTask: vi.fn(),
    updateScheduledTask: vi.fn(),
  };

  afterEach(async () => {
    vi.clearAllMocks();
    await app?.close();
  });

  describe('GET /api/v1/scheduled-tasks/budgets', () => {
    it('answers the summary and is not routed to getScheduledTask', async () => {
      app = await buildApp({ service });
      service.getScheduledTaskBudgetSummary.mockResolvedValue(SUMMARY);

      const res = await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets?includeTaskCount=true')
        .expect(200);

      expect(res.body).toEqual(SUMMARY);
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(service.getScheduledTaskBudgetSummary).toHaveBeenCalledWith(
        USER.at,
        USER.bucket,
        true,
      );
      expect(service.getScheduledTask).not.toHaveBeenCalled();
    });

    it('passes no task count request when the query is absent', async () => {
      app = await buildApp({ service });
      service.getScheduledTaskBudgetSummary.mockResolvedValue(SUMMARY);

      await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets')
        .expect(200);

      expect(service.getScheduledTaskBudgetSummary).toHaveBeenCalledWith(
        USER.at,
        USER.bucket,
        undefined,
      );
    });

    it('answers 400 for an invalid includeTaskCount', async () => {
      app = await buildApp({ service });

      await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets?includeTaskCount=maybe')
        .expect(400);

      expect(service.getScheduledTaskBudgetSummary).not.toHaveBeenCalled();
    });

    it('answers 401 without a session and 403 when the feature is off', async () => {
      app = await buildApp({ service, isSignedIn: false });
      await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets')
        .expect(401);
      await app.close();

      app = await buildApp({ service, isFeatureEnabled: false });
      await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets')
        .expect(403);
      expect(service.getScheduledTaskBudgetSummary).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/v1/scheduled-tasks/budgets/tasks', () => {
    it('answers the task list and is not routed to getScheduledTask', async () => {
      app = await buildApp({ service });
      service.listScheduledTaskBudgets.mockResolvedValue(LIST);

      const res = await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets/tasks')
        .expect(200);

      expect(res.body).toEqual(LIST);
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(service.listScheduledTaskBudgets).toHaveBeenCalledWith(
        USER.at,
        USER.bucket,
      );
      expect(service.getScheduledTask).not.toHaveBeenCalled();
    });

    it('answers 403 when the feature is off', async () => {
      app = await buildApp({ service, isFeatureEnabled: false });

      await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets/tasks')
        .expect(403);
    });
  });

  describe('PUT /api/v1/scheduled-tasks/budgets', () => {
    it('answers 200 with the save result and is not routed to updateScheduledTask', async () => {
      app = await buildApp({ service });
      service.saveScheduledTaskBudgets.mockResolvedValue(SAVED);
      const body = {
        defaultBudget: 'PRJ/team-a',
        tasks: [
          { id: 'sched_2', budget: 'ORG/personal' },
          { id: 'sched_5', budget: null },
        ],
      };

      const res = await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send(body)
        .expect(200);

      expect(res.body).toEqual(SAVED);
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(service.saveScheduledTaskBudgets).toHaveBeenCalledWith(
        USER.sub,
        USER.at,
        USER.bucket,
        body,
      );
      expect(service.updateScheduledTask).not.toHaveBeenCalled();
    });

    it('accepts an empty body and a null default', async () => {
      app = await buildApp({ service });
      service.saveScheduledTaskBudgets.mockResolvedValue(SAVED);

      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({})
        .expect(200);
      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({ defaultBudget: null })
        .expect(200);
    });

    it.each([
      ['a malformed default', { defaultBudget: 'a/b/c' }],
      ['a numeric default', { defaultBudget: 7 }],
      ['a malformed task budget', { tasks: [{ id: 's1', budget: '%/x' }] }],
      ['a missing task budget', { tasks: [{ id: 's1' }] }],
      ['an invalid task id', { tasks: [{ id: '../x', budget: null }] }],
      [
        'more than 500 tasks',
        {
          tasks: Array.from({ length: 501 }, (_, index) => ({
            id: `s${index}`,
            budget: null,
          })),
        },
      ],
      ['tasks that are not an array', { tasks: 'x' }],
      ['an unknown property', { defaults: 'PRJ/team-a' }],
      [
        'an unknown task property',
        { tasks: [{ id: 's1', budget: null, x: 1 }] },
      ],
    ])('answers 400 for %s', async (_name, body) => {
      app = await buildApp({ service });

      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send(body)
        .expect(400);

      expect(service.saveScheduledTaskBudgets).not.toHaveBeenCalled();
    });

    it('accepts exactly 500 tasks', async () => {
      app = await buildApp({ service });
      service.saveScheduledTaskBudgets.mockResolvedValue(SAVED);

      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({
          tasks: Array.from({ length: 500 }, (_, index) => ({
            id: `s${index}`,
            budget: null,
          })),
        })
        .expect(200);
    });

    it('answers 401 without a session and 403 when the feature is off', async () => {
      app = await buildApp({ service, isSignedIn: false });
      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({})
        .expect(401);
      await app.close();

      app = await buildApp({ service, isFeatureEnabled: false });
      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({})
        .expect(403);
      expect(service.saveScheduledTaskBudgets).not.toHaveBeenCalled();
    });

    it('answers 403 scheduledTaskAdminConsentRequired for a body with changes, and 200 syncPending for an empty body, when consent is missing', async () => {
      const fetchCore = vi.fn();
      const userConfig = makeUserConfig();
      const realService = createScheduledTasksService(
        makeDialClient(fetchCore),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent(
          makeExternalServices({
            authenticationType: 'DIAL_NATIVE',
            appLevelAuthStatus: 'SIGNED_OUT',
          }),
        ) as never,
        makeUserBudgets(['PRJ/team-a']),
        userConfig,
      );
      app = await buildApp({ service: realService });

      const denied = await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({ defaultBudget: 'PRJ/team-a' })
        .expect(403);
      expect(denied.body.code).toBe('scheduledTaskAdminConsentRequired');

      const pending = await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({})
        .expect(200);
      expect(pending.body).toEqual({
        defaultBudget: null,
        syncPending: true,
        updated: [],
        failed: [],
      });
      expect(fetchCore).not.toHaveBeenCalled();
    });
  });
});
