import {
  INestApplication,
  ServiceUnavailableException,
  UnauthorizedException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserBudgetsController } from './user-budgets.controller';
import { UserBudgetsService } from './user-budgets.service';

const TEST_USER = { sub: 'user-123', at: 'test-access-token', bucket: 'b' };

const buildApp = async (service: unknown): Promise<INestApplication> => {
  const moduleRef = await Test.createTestingModule({
    controllers: [UserBudgetsController],
    providers: [{ provide: UserBudgetsService, useValue: service }],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.use(
    (
      req: Express.Request & { user?: unknown },
      _res: unknown,
      next: () => void,
    ) => {
      req.user = TEST_USER;
      next();
    },
  );
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  await app.listen(0, '127.0.0.1');
  return app;
};

/* Raw JSON so the sentinel is parsed exactly as the SDK would parse it. */
const TWO_BUDGETS = JSON.parse(`{
  "autoBudgetSelection": true,
  "budgetMandatory": false,
  "defaultBudget": "ORG/team-a",
  "budgets": [
    { "budget": "ORG/team-a", "costObject": "ORG", "default": true,
      "windows": {
        "day": { "total": 9223372036854775807, "used": 1.2, "resetsAt": "2026-12-03T00:00:00Z" },
        "month": { "total": 200, "used": 42.5 }
      } },
    { "budget": "ORG/research", "costObject": "ORG", "default": false,
      "slices": [ { "slice": "gpt-4o", "windows": {
        "day": { "total": 20, "used": 3 }, "month": { "total": 300, "used": 61 } } } ] }
  ]
}`);

describe('UserBudgetsController (integration)', () => {
  let app: INestApplication;
  let service: { getUserBudgets: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    service = { getUserBudgets: vi.fn() };
    app = await buildApp(service);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await app.close();
  });

  describe('GET /api/v1/user/budgets', () => {
    it('lists budgets in Core order with a no-store header', async () => {
      service.getUserBudgets.mockResolvedValue(TWO_BUDGETS);

      const res = await request(app.getHttpServer())
        .get('/api/v1/user/budgets')
        .expect(200);

      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.body.budgets.map((b: { budget: string }) => b.budget)).toEqual(
        ['ORG/team-a', 'ORG/research'],
      );
      expect(res.body.defaultBudget).toBe('ORG/team-a');
      expect(res.body.autoBudgetSelection).toBe(true);
      expect(res.body.budgetMandatory).toBe(false);
      expect(service.getUserBudgets).toHaveBeenCalledWith(TEST_USER.at);
    });

    it('returns 401 when the service rejects the session', async () => {
      service.getUserBudgets.mockRejectedValue(new UnauthorizedException());
      await request(app.getHttpServer())
        .get('/api/v1/user/budgets')
        .expect(401);
    });

    it('returns the empty list Core sends when spending limits are off', async () => {
      const body = {
        autoBudgetSelection: false,
        budgetMandatory: false,
        budgets: [],
      };
      service.getUserBudgets.mockResolvedValue(body);

      const res = await request(app.getHttpServer())
        .get('/api/v1/user/budgets')
        .expect(200);

      expect(res.body).toEqual(body);
    });

    it('does not rewrite values', async () => {
      service.getUserBudgets.mockResolvedValue(TWO_BUDGETS);

      const res = await request(app.getHttpServer())
        .get('/api/v1/user/budgets')
        .expect(200);

      const first = res.body.budgets[0].windows;
      expect(first.day.total).toBeGreaterThanOrEqual(2 ** 53);
      expect(first.day.resetsAt).toBe('2026-12-03T00:00:00Z');
      expect(first.month).not.toHaveProperty('resetsAt');
      expect(res.body.budgets[1]).not.toHaveProperty('windows');
    });

    it('returns 503 when DIAL Core is unreachable', async () => {
      service.getUserBudgets.mockRejectedValue(
        new ServiceUnavailableException(),
      );
      await request(app.getHttpServer())
        .get('/api/v1/user/budgets')
        .expect(503);
    });
  });
});
