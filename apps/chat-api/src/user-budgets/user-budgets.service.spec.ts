import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../dial/dial-client.service';
import { UserBudgetErrorCode } from './types/user-budget-error-code.enum';
import { UserBudgetsService } from './user-budgets.service';

const TOKEN = 'session-token-for-budgets';

const okResponse = (data: unknown) =>
  ({ error: undefined, response: { status: 200 }, data }) as never;

const errResponse = (status: number, error: unknown = { message: 'x' }) =>
  ({ error, response: { status }, data: undefined }) as never;

/*
 * Parsed from raw JSON the way the SDK does, so the sentinel arrives as the
 * float `9223372036854776000` rather than the exact Long.
 */
const CORE_BODY = JSON.parse(`{
  "autoBudgetSelection": false,
  "budgetMandatory": true,
  "defaultBudget": "ORG/team-a",
  "budgets": [
    {
      "budget": "ORG/team-a",
      "costObject": "ORG",
      "default": true,
      "windows": {
        "day": { "total": 9223372036854775807, "used": 1.2, "resetsAt": "2026-12-03T00:00:00Z" },
        "month": { "total": 200, "used": 42.5 }
      }
    }
  ]
}`);

describe('UserBudgetsService', () => {
  let sdkClient: {
    getUserBudgets: ReturnType<typeof vi.fn>;
    putUserDefaultBudget: ReturnType<typeof vi.fn>;
  };
  let service: UserBudgetsService;

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    sdkClient = { getUserBudgets: vi.fn(), putUserDefaultBudget: vi.fn() };
    service = new UserBudgetsService({
      client: sdkClient,
    } as unknown as DialClientService);
  });

  describe('getUserBudgets', () => {
    it('returns the Core body as received', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(CORE_BODY));

      const result = await service.getUserBudgets(TOKEN);

      expect(result).toBe(CORE_BODY);
      const windows = result.budgets[0].windows;
      expect(windows?.day.total).toBeGreaterThanOrEqual(2 ** 53);
      expect(windows?.day.resetsAt).toBe('2026-12-03T00:00:00Z');
      expect(windows?.month).not.toHaveProperty('resetsAt');
      expect(result.budgets[0]).not.toHaveProperty('displayName');
    });

    it('keeps a null defaultBudget as Core sends it', async () => {
      const body = { ...CORE_BODY, defaultBudget: null };
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(body));

      const result = await service.getUserBudgets(TOKEN);

      expect(result.defaultBudget).toBeNull();
    });

    it('forwards a resetsAt carrying a non-UTC offset unchanged', async () => {
      const body = JSON.parse(
        JSON.stringify(CORE_BODY).replace(
          '2026-12-03T00:00:00Z',
          '2026-12-03T00:00:00+01:00',
        ),
      );
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(body));

      const result = await service.getUserBudgets(TOKEN);

      expect(result.budgets[0].windows?.day.resetsAt).toBe(
        '2026-12-03T00:00:00+01:00',
      );
    });

    it('sends the session token as the bearer', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(CORE_BODY));

      await service.getUserBudgets(TOKEN);

      expect(sdkClient.getUserBudgets).toHaveBeenCalledWith({
        headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }),
      });
    });

    it('does not write the access token to the logs', async () => {
      const debug = vi.spyOn(Logger.prototype, 'debug');
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(CORE_BODY));

      await service.getUserBudgets(TOKEN);

      expect(JSON.stringify(debug.mock.calls)).not.toContain(TOKEN);
    });

    it('maps a Core 401 to UnauthorizedException', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(errResponse(401));
      await expect(service.getUserBudgets(TOKEN)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('maps a Core 500 to BadGatewayException', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(errResponse(500));
      await expect(service.getUserBudgets(TOKEN)).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('maps a network error to ServiceUnavailableException', async () => {
      sdkClient.getUserBudgets.mockRejectedValue(new TypeError('fetch failed'));
      await expect(service.getUserBudgets(TOKEN)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('assertBudgetsHeld', () => {
    it('reads no budgets when no id is named', async () => {
      await service.assertBudgetsHeld(TOKEN, []);

      expect(sdkClient.getUserBudgets).not.toHaveBeenCalled();
    });

    it('accepts ids the caller holds', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(CORE_BODY));

      await expect(
        service.assertBudgetsHeld(TOKEN, ['ORG/team-a']),
      ).resolves.toBeUndefined();
      expect(sdkClient.getUserBudgets).toHaveBeenCalledTimes(1);
    });

    it('refuses with 400, the not-held code and the given field when one id is not held', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(CORE_BODY));

      const error = await service
        .assertBudgetsHeld(TOKEN, ['ORG/team-a', 'PRJ/other'], 'scheduler')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        statusCode: 400,
        code: UserBudgetErrorCode.BudgetNotHeld,
        field: 'scheduler',
      });
    });

    it('names the field from the first id that is not held when given a function', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(CORE_BODY));

      const error = await service
        .assertBudgetsHeld(TOKEN, ['ORG/team-a', 'PRJ/other'], (id) =>
          id === 'PRJ/other' ? 'scheduler' : 'chat',
        )
        .catch((e: unknown) => e);

      expect((error as BadRequestException).getResponse()).toMatchObject({
        field: 'scheduler',
      });
    });

    it('reports the field budget by default', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(okResponse(CORE_BODY));

      const error = await service
        .assertBudgetsHeld(TOKEN, ['PRJ/other'])
        .catch((e: unknown) => e);

      expect((error as BadRequestException).getResponse()).toMatchObject({
        field: 'budget',
      });
    });

    it('maps a failing Core read like getUserBudgets does', async () => {
      sdkClient.getUserBudgets.mockResolvedValue(errResponse(500));

      await expect(
        service.assertBudgetsHeld(TOKEN, ['ORG/team-a']),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe('putDefaultBudget', () => {
    it('sets the default and returns the Core body', async () => {
      sdkClient.putUserDefaultBudget.mockResolvedValue(
        okResponse({ budget: 'ORG/research' }),
      );

      const result = await service.putDefaultBudget(TOKEN, 'ORG/research');

      expect(result).toEqual({ budget: 'ORG/research' });
      expect(sdkClient.putUserDefaultBudget).toHaveBeenCalledWith({
        headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }),
        body: { budget: 'ORG/research' },
      });
    });

    it('sends an explicit null upstream, not {}, and returns Core null body', async () => {
      sdkClient.putUserDefaultBudget.mockResolvedValue(
        okResponse({ budget: null }),
      );

      const result = await service.putDefaultBudget(TOKEN, null);

      expect(result).toEqual({ budget: null });
      const [{ body }] = sdkClient.putUserDefaultBudget.mock.calls[0];
      expect(body).toStrictEqual({ budget: null });
      expect(JSON.stringify(body)).toBe('{"budget":null}');
    });

    it('surfaces the Core 400 message', async () => {
      sdkClient.putUserDefaultBudget.mockResolvedValue(
        errResponse(400, {
          error: { message: 'You hold no budget ORG/other' },
        }),
      );

      const error = await service
        .putDefaultBudget(TOKEN, 'ORG/other')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).message).toBe(
        'You hold no budget ORG/other',
      );
    });

    it('maps a Core 403 without the upstream text', async () => {
      sdkClient.putUserDefaultBudget.mockResolvedValue(
        errResponse(403, { error: { message: 'internal key detail' } }),
      );

      const error = await service
        .putDefaultBudget(TOKEN, 'ORG/a')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect(
        JSON.stringify((error as ForbiddenException).getResponse()),
      ).not.toContain('internal key detail');
    });

    it('maps a Core 401 without the upstream text', async () => {
      sdkClient.putUserDefaultBudget.mockResolvedValue(
        errResponse(401, { error: { message: 'token detail' } }),
      );

      const error = await service
        .putDefaultBudget(TOKEN, 'ORG/a')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(UnauthorizedException);
      expect(
        JSON.stringify((error as UnauthorizedException).getResponse()),
      ).not.toContain('token detail');
    });

    it('maps a network error to ServiceUnavailableException', async () => {
      sdkClient.putUserDefaultBudget.mockRejectedValue(
        new TypeError('fetch failed'),
      );
      await expect(service.putDefaultBudget(TOKEN, null)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });
});
