import {
  BadRequestException,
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
  let service: {
    getUserBudgets: ReturnType<typeof vi.fn>;
    putDefaultBudget: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    service = { getUserBudgets: vi.fn(), putDefaultBudget: vi.fn() };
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

    it('forwards a top-level costObject unchanged', async () => {
      service.getUserBudgets.mockResolvedValue({
        ...TWO_BUDGETS,
        costObject: 'ORG',
      });

      const res = await request(app.getHttpServer())
        .get('/api/v1/user/budgets')
        .expect(200);

      expect(res.body.costObject).toBe('ORG');
    });

    it('omits costObject when Core does not send it', async () => {
      service.getUserBudgets.mockResolvedValue(TWO_BUDGETS);

      const res = await request(app.getHttpServer())
        .get('/api/v1/user/budgets')
        .expect(200);

      expect(res.body).not.toHaveProperty('costObject');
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

  describe('PUT /api/v1/user/budgets/default', () => {
    const put = (body: unknown) =>
      request(app.getHttpServer())
        .put('/api/v1/user/budgets/default')
        .send(body as object);

    it('sets the default', async () => {
      service.putDefaultBudget.mockResolvedValue({ budget: 'ORG/research' });

      const res = await put({ budget: 'ORG/research' }).expect(200);

      expect(res.body).toEqual({ budget: 'ORG/research' });
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(service.putDefaultBudget).toHaveBeenCalledWith(
        TEST_USER.at,
        'ORG/research',
      );
    });

    it('clears the default with null', async () => {
      service.putDefaultBudget.mockResolvedValue({ budget: null });

      const res = await put({ budget: null }).expect(200);

      expect(res.body).toEqual({ budget: null });
      expect(service.putDefaultBudget).toHaveBeenCalledWith(TEST_USER.at, null);
    });

    it.each([
      ['a missing budget', {}],
      ['an empty budget', { budget: '' }],
      ['an extra property', { budget: 'ORG/a', other: 1 }],
    ])('returns 400 for %s without calling the service', async (_n, body) => {
      await put(body).expect(400);
      expect(service.putDefaultBudget).not.toHaveBeenCalled();
    });

    it('passes the Core 400 message through', async () => {
      service.putDefaultBudget.mockRejectedValue(
        new BadRequestException('You hold no budget ORG/other'),
      );

      const res = await put({ budget: 'ORG/other' }).expect(400);

      expect(res.body.message).toBe('You hold no budget ORG/other');
    });

    it('returns 401 when the service rejects the session', async () => {
      service.putDefaultBudget.mockRejectedValue(new UnauthorizedException());
      await put({ budget: 'ORG/a' }).expect(401);
    });
  });
});
