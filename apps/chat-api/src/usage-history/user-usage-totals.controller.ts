import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { type HttpRequest } from '../http';
import { GetUserUsageTotalsQueryDto } from './dto/get-user-usage-totals-query.dto';
import { UserUsageTotalsResponseDto } from './dto/user-usage-totals-response.dto';
import { UsageTotalsService } from './usage-totals.service';

/*
 * The light companion of UserUsageHistoryController, mounted beside it at
 * `user`: two numbers per period instead of a history (see
 * openspec/changes/archive/2026-12-01-add-usage-spend-totals/design.md, D1).
 */
@ApiTags('user')
@Controller({ path: 'user', version: '1' })
export class UserUsageTotalsController {
  constructor(private readonly usageTotalsService: UsageTotalsService) {}

  @Get('usage/totals')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      "Get the caller's budget-paid spend for the current UTC period and the same time of the previous one",
    description:
      "Returns the signed-in user's spend and request count from DIAL Analytics (ADAS) across all " +
      'of their budgets, for the current UTC day, ISO week (Monday start) or month from its start ' +
      'to the request time (`current`), and for the previous day, week or month over the same ' +
      'elapsed time, cut at its own end (`previous`): on 20 October, 1–20 October and 1–20 ' +
      'September; on 31 March, all of February. Only model calls a budget paid for count ' +
      '(`budget_outcome` `paid`, as DIAL Core logs the charged budget, ai-dial-core#2308), each at ' +
      'its own price, so calls charged to no budget and rows written before Core logged the ' +
      'budget are not counted. Without budget columns in DIAL Analytics the answer is ' +
      "`budget_unsupported`. The BFF forwards the caller's session access token to ADAS, and both " +
      "queries keep only the caller's own rows (`user_hash = caller.user_hash`). When ADAS cannot " +
      'answer, or either window fails, the response is still `200`, with `available: false` and ' +
      'a `reason`. Not cached.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Spend totals of both windows (`available: true`), or why they are not available ' +
      '(`available: false` with `reason`)',
    type: UserUsageTotalsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Missing, repeated or unknown `period`, or another query parameter',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  getUserUsageTotals(
    @Req() req: HttpRequest,
    @Query() query: GetUserUsageTotalsQueryDto,
  ): Promise<UserUsageTotalsResponseDto> {
    const { at } = req.user as SessionUser;
    return this.usageTotalsService.getUsageTotals(at, query.period);
  }
}
