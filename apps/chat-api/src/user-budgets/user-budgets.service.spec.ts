import {
  BadGatewayException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../dial/dial-client.service';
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
  let sdkClient: { getUserBudgets: ReturnType<typeof vi.fn> };
  let service: UserBudgetsService;

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    sdkClient = { getUserBudgets: vi.fn() };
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
});
