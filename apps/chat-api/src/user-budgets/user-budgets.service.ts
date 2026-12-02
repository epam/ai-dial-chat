import { HttpException, Injectable, Logger } from '@nestjs/common';
import {
  extractDialErrorMessage,
  handleDialFetchError,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import { DialClientService } from '../dial/dial-client.service';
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
          `DIAL Core get user budgets error: status=${result.response.status} body=${JSON.stringify(result.error)}`,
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
          `get user budgets threw before a response was received: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return handleDialFetchError(err, 'get user budgets', this.logger, 0);
    }
  }
}
