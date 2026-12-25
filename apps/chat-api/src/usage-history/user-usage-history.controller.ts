import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { type HttpRequest } from '../http';
import { GetUserUsageHistoryQueryDto } from './dto/get-user-usage-history-query.dto';
import { UserUsageHistoryResponseDto } from './dto/user-usage-history-response.dto';
import { toBudgetRequest } from './queries/usage-history.queries';
import type { UsageHistorySpan } from './types/usage-history-span';
import { UsageHistoryService } from './usage-history.service';

/*
 * The DTO lets exactly one of `period` and the pair `from` and `to` through;
 * the throw only keeps the span total without a cast.
 */
const toSpan = ({
  period,
  from,
  to,
}: GetUserUsageHistoryQueryDto): UsageHistorySpan => {
  if (from !== undefined && to !== undefined) return { from, to };
  if (period !== undefined) return period;
  throw new BadRequestException('period, or from and to, is required');
};

/*
 * Mounted at `user` beside UserLimitsController, which proxies DIAL Core's
 * live counters; this route reads history from DIAL Analytics (ADAS) instead,
 * so it lives in its own domain (see
 * openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md).
 */
@ApiTags('user')
@Controller({ path: 'user', version: '1' })
export class UserUsageHistoryController {
  constructor(private readonly usageHistoryService: UsageHistoryService) {}

  @Get('usage/history')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      "Get the caller's own usage history for the current UTC day, week or month, or a range of " +
      'UTC dates',
    description:
      "Returns the signed-in user's spend and request counts from DIAL Analytics (ADAS) for the " +
      'current UTC day, ISO week (Monday start) or month, from its start to the request time, or ' +
      'with `from` and `to` instead for a range of at most 31 UTC dates, both inclusive, from the ' +
      'first day of the previous UTC month through the current date: ' +
      'totals, one zero-filled entry per UTC date, the top 10 root deployments by spend plus an ' +
      '`other` remainder, and the split by client type when the `usage_client_identity` ' +
      'enrichment is available. Each user request counts once (root spans only), with its ' +
      'chain-inclusive price. With `costObject` and `policy` (a `budgets` entry of ' +
      '`GET /user/limits`), every figure is narrowed to the model calls that budget paid for, ' +
      'each at its own price, as DIAL Core logs the charged budget (ai-dial-core#2308). With ' +
      '`budget` instead (the instance id of a `budgets` entry of `GET /user/budgets`), it covers ' +
      'every call that budget paid for, whatever policy it had at the time. Without the budget ' +
      'columns in DIAL Analytics the answer is `budget_unsupported`. ' +
      "The BFF forwards the caller's session access token to ADAS, and every query keeps only " +
      "the caller's own rows (`user_hash = caller.user_hash`, resolved by ADAS from the token), " +
      'on top of the ADAS row policies, so an ADAS administrator also sees only their own usage; ' +
      'a caller who cannot read the usage log, an ADAS without query caller values, or a column ' +
      'policy that hides `user_hash` from the caller gets ' +
      '`forbidden`. When ADAS cannot answer, the response is still `200`, ' +
      'with `available: false` and a `reason`. Not cached.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Usage history (`available: true`), or why it is not available (`available: false` with `reason`)',
    type: UserUsageHistoryResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Neither or both of `period` and the range; an unknown `period`; only one of `from` and ' +
      '`to`; a repeated, malformed or impossible date, `from` after `to`, `to` after the current ' +
      'UTC date, `from` before the first day of the previous UTC month, or more than 31 dates; ' +
      'only one of `costObject` and `policy`, `budget` with either of them, an empty or over-long ' +
      'one; or an unexpected query parameter. The messages name the parameters at fault',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  getUserUsageHistory(
    @Req() req: HttpRequest,
    @Query() query: GetUserUsageHistoryQueryDto,
  ): Promise<UserUsageHistoryResponseDto> {
    const { at } = req.user as SessionUser;
    return this.usageHistoryService.getUsageHistory(
      at,
      toSpan(query),
      toBudgetRequest(query),
    );
  }
}
