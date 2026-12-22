import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Response } from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
  makeExternalServices,
  makeSchedulerConsent,
  makeUserBudgets,
} from './scheduled-tasks.fixtures';

const USER = { sub: 'user-1', at: 'test-token', bucket: 'bucket' };

const LIST = {
  tasks: [
    { id: 'sched_1', displayName: 'Daily summary', budget: 'PRJ/team-a' },
    { id: 'sched_2', displayName: 'Weekly digest', budget: null },
  ],
};
const SAVED = {
  updated: ['sched_2', 'sched_7'],
  repauseFailed: ['sched_7'],
  failed: [{ id: 'sched_9', code: 'signInRequired' }],
};

const buildApp = async ({
  service,
  isFeatureEnabled = true,
  isBudgetsFlagOn = true,
  isSignedIn = true,
}: {
  service: unknown;
  isFeatureEnabled?: boolean;
  isBudgetsFlagOn?: boolean;
  isSignedIn?: boolean;
}): Promise<INestApplication> => {
  const module = await Test.createTestingModule({
    controllers: [ScheduledTasksController],
    providers: [
      { provide: ScheduledTasksService, useValue: service },
      ScheduledTaskBudgetsGate,
      {
        provide: FeatureFlagsService,
        useValue: { isEnabled: vi.fn().mockResolvedValue(isBudgetsFlagOn) },
      },
      { provide: UserRolesService, useValue: { getRoles: () => [] } },
    ],
  })
    .overrideGuard(FeatureGuard)
    .useValue({ canActivate: () => isFeatureEnabled })
    .compile();
  const app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.use((req: HttpRequest, res: Response, next: NextFunction) => {
    if (!isSignedIn) {
      res.status(401).json({ statusCode: 401, message: 'Unauthorized' });
      return;
    }
    req.user = USER as unknown as HttpRequest['user'];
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
    listScheduledTaskBudgets: vi.fn(),
    saveScheduledTaskBudgets: vi.fn(),
    getScheduledTask: vi.fn(),
    updateScheduledTask: vi.fn(),
  };

  afterEach(async () => {
    vi.clearAllMocks();
    await app?.close();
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
      expect(service.listScheduledTaskBudgets).toHaveBeenCalledWith(USER.at);
      expect(service.getScheduledTask).not.toHaveBeenCalled();
    });

    it('answers 403 when the feature is off', async () => {
      app = await buildApp({ service, isFeatureEnabled: false });

      await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets/tasks')
        .expect(403);
    });

    it('answers 403 without calling the service when the budgets flag is off', async () => {
      app = await buildApp({ service, isBudgetsFlagOn: false });

      await request(app.getHttpServer())
        .get('/api/v1/scheduled-tasks/budgets/tasks')
        .expect(403);

      expect(service.listScheduledTaskBudgets).not.toHaveBeenCalled();
    });
  });

  describe('PUT /api/v1/scheduled-tasks/budgets', () => {
    it('answers 200 with the save result and is not routed to updateScheduledTask', async () => {
      app = await buildApp({ service });
      service.saveScheduledTaskBudgets.mockResolvedValue(SAVED);
      const body = {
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
        body,
      );
      expect(service.updateScheduledTask).not.toHaveBeenCalled();
    });

    it.each([
      ['an empty body', {}],
      ['an empty tasks array', { tasks: [] }],
      [
        'the former defaultBudget field',
        { defaultBudget: 'PRJ/team-a', tasks: [{ id: 's1', budget: null }] },
      ],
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
      [
        'the same task id twice',
        {
          tasks: [
            { id: 's1', budget: null },
            { id: 's2', budget: null },
            { id: 's1', budget: 'PRJ/team-a' },
          ],
        },
      ],
      [
        'an unknown property',
        { defaults: 'PRJ/team-a', tasks: [{ id: 's1', budget: null }] },
      ],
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
        .send({ tasks: [{ id: 's1', budget: null }] })
        .expect(401);
      await app.close();

      app = await buildApp({ service, isFeatureEnabled: false });
      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({ tasks: [{ id: 's1', budget: null }] })
        .expect(403);
      expect(service.saveScheduledTaskBudgets).not.toHaveBeenCalled();
    });

    it('answers 403 without calling the service when the budgets flag is off', async () => {
      app = await buildApp({ service, isBudgetsFlagOn: false });

      await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({ tasks: [{ id: 's1', budget: null }] })
        .expect(403);

      expect(service.saveScheduledTaskBudgets).not.toHaveBeenCalled();
    });

    it('answers 403 scheduledTaskAdminConsentRequired and writes nothing when consent is missing', async () => {
      const fetchCore = vi.fn();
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
      );
      app = await buildApp({ service: realService });

      const denied = await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({ tasks: [{ id: 'sched_2', budget: 'PRJ/team-a' }] })
        .expect(403);

      expect(denied.body.code).toBe('scheduledTaskAdminConsentRequired');
      expect(fetchCore).not.toHaveBeenCalled();
    });

    it('answers 400 budgetNotHeld for a budget the caller does not hold', async () => {
      const fetchCore = vi.fn();
      const realService = createScheduledTasksService(
        makeDialClient(fetchCore),
        makeConfigService('scheduler-app') as never,
        makeCacheManager() as never,
        { resolveDeploymentItem: vi.fn() } as never,
        makeSchedulerConsent() as never,
        makeUserBudgets(['PRJ/team-a']),
      );
      app = await buildApp({ service: realService });

      const refused = await request(app.getHttpServer())
        .put('/api/v1/scheduled-tasks/budgets')
        .send({ tasks: [{ id: 'sched_2', budget: 'PRJ/other' }] })
        .expect(400);

      expect(refused.body).toMatchObject({
        code: 'budgetNotHeld',
        field: 'budget',
      });
      expect(fetchCore).not.toHaveBeenCalled();
    });
  });
});
