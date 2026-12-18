import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  extractDialErrorMessage,
  handleDialFetchError,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  describeErrorForLog,
  describeUpstreamErrorBodyForLog,
} from '../common/utils/log-safe';
import { DialClientService } from '../dial/dial-client.service';
import { ScheduledTaskErrorCode } from '../scheduled-tasks/types/scheduled-task-error-code.enum';
import type { DefaultBudgetResponseDto } from './dto/default-budget-response.dto';
import type { UserBudgetsResponseDto } from './dto/user-budgets-response.dto';

@Injectable()
export class UserBudgetsService {
  private readonly logger = new Logger(UserBudgetsService.name);

  constructor(private readonly dialClient: DialClientService) {}

  /**
   * Lists the DIAL Core budgets the session user holds, forwarding Core's
   * body unchanged. The SDK types every field optional, so the body is cast to
   * the DTO that declares the always-present ones required.
   * @param accessToken - session access token sent as the upstream bearer
   */
  async getUserBudgets(accessToken: string): Promise<UserBudgetsResponseDto> {
    this.logger.debug('Fetching user budgets from DIAL Core');
    try {
      const result = await this.dialClient.client.getUserBudgets({
        headers: getBearerAuthHeaders(accessToken),
      });
      if (result.error) {
        this.logger.debug(
          `DIAL Core get user budgets error: status=${result.response.status} body=${describeUpstreamErrorBodyForLog(result.error)}`,
        );
        return mapDialHttpStatus(
          result.response.status,
          'get user budgets',
          this.logger,
          result.error,
          extractDialErrorMessage(result.error),
        );
      }
      return result.data as unknown as UserBudgetsResponseDto;
    } catch (err) {
      if (!(err instanceof HttpException)) {
        this.logger.debug(
          `get user budgets threw before a response was received: ${describeErrorForLog(err)}`,
        );
      }
      return handleDialFetchError(err, 'get user budgets', this.logger, 0);
    }
  }

  /**
   * Refuses budget ids the caller does not hold. Reads DIAL Core's budget list
   * only when there is an id to check, so a Core outage does not block a
   * request that names none. A failing read is mapped as `getUserBudgets` does.
   * @param accessToken - session access token sent as the upstream bearer
   * @param ids - explicit `<costObject>/<id>` budgets a request names
   * @param field - request field reported in the `400` body, or a function naming it from the first id that is not held
   */
  async assertBudgetsHeld(
    accessToken: string,
    ids: string[],
    field: string | ((id: string) => string) = 'budget',
  ): Promise<void> {
    if (ids.length === 0) return;
    const { budgets } = await this.getUserBudgets(accessToken);
    const held = new Set(budgets.map(({ budget }) => budget));
    const missing = ids.find((id) => !held.has(id));
    if (missing === undefined) return;
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: ScheduledTaskErrorCode.BudgetNotHeld,
      field: typeof field === 'function' ? field(missing) : field,
      message: 'The selected budget is not available to you.',
    });
  }

  /**
   * Sets or clears the session user's default budget in DIAL Core. Core's
   * `400` text ("You hold no budget ...") reaches the caller; `401`/`403` text
   * is withheld by the shared mapper.
   * @param accessToken - session access token sent as the upstream bearer
   * @param budget - `<costObject>/<id>` to set, or `null` to clear
   */
  async putDefaultBudget(
    accessToken: string,
    budget: string | null,
  ): Promise<DefaultBudgetResponseDto> {
    this.logger.debug('Updating default budget in DIAL Core');
    try {
      const result = await this.dialClient.client.putUserDefaultBudget({
        headers: getBearerAuthHeaders(accessToken),
        /*
         * The SDK types `DefaultBudget` as `{ budget?: string }`, which cannot
         * hold `null`. DIAL Core answers 400 to `{}` and clears the default
         * only on an explicit JSON `null`, so the value goes through a cast.
         */
        body: { budget } as unknown as { budget?: string },
      });
      if (result.error) {
        this.logger.debug(
          `DIAL Core put default budget error: status=${result.response.status} body=${describeUpstreamErrorBodyForLog(result.error)}`,
        );
        return mapDialHttpStatus(
          result.response.status,
          'put default budget',
          this.logger,
          result.error,
          extractDialErrorMessage(result.error),
        );
      }
      return result.data as unknown as DefaultBudgetResponseDto;
    } catch (err) {
      if (!(err instanceof HttpException)) {
        this.logger.debug(
          `put default budget threw before a response was received: ${describeErrorForLog(err)}`,
        );
      }
      return handleDialFetchError(err, 'put default budget', this.logger, 0);
    }
  }
}
