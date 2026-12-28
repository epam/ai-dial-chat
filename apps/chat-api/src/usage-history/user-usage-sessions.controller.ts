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
import { GetUserUsageSessionsQueryDto } from './dto/get-user-usage-sessions-query.dto';
import { UserUsageSessionsResponseDto } from './dto/user-usage-sessions-response.dto';
import { toBudgetRequest } from './queries/usage-history.queries';
import type { UsageSessionsSpan } from './types/usage-sessions-span';
import { decodeSessionsCursor } from './usage-sessions-cursor';
import { UsageSessionsService } from './usage-sessions.service';

/*
 * The DTO lets exactly one of `period` and `date` through; the throw only
 * keeps the span total without a cast.
 */
const toSpan = (
  period: GetUserUsageSessionsQueryDto['period'],
  date: string | undefined,
): UsageSessionsSpan => {
  if (date !== undefined) return { date };
  if (period !== undefined) return { period };
  throw new BadRequestException('period or date is required');
};

/*
 * The third usage route, mounted beside the history and totals controllers
 * at `user`: the caller's sessions instead of days and deployments (see
 * openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md, D1).
 */
@ApiTags('user')
@Controller({ path: 'user', version: '1' })
export class UserUsageSessionsController {
  constructor(private readonly usageSessionsService: UsageSessionsService) {}

  @Get('usage/sessions')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      "Get the caller's own sessions for the current UTC day, week or month, or one UTC date",
    description:
      "Returns the signed-in user's sessions from DIAL Analytics (ADAS) for the current UTC day, " +
      'ISO week (Monday start) or month, from its start to the request time (`period`), or for one ' +
      'UTC calendar date (`date=YYYY-MM-DD`, from the first day of the previous UTC month through ' +
      'today; the window ends at the next midnight, or at the request time for today), so a client ' +
      'can open one day of its activity calendar; exactly one of `period` and `date` is required, ' +
      'and with `date` every figure counts only that date. A session is a chat conversation ' +
      "or a coding-agent session, keyed by the client's own session id from the " +
      '`usage_client_identity` enrichment of the recommended ADAS catalog. Each session has its ' +
      'first and latest request, turns, model calls and spend; the window has totals over every ' +
      'session, the calls without a session id, and the distinct sessions per UTC date. A ' +
      'session counts the priced model calls at every depth of the call chain (`deployment_price`), ' +
      'so its figures differ from the usage history, which counts root spans. The sessions of the ' +
      'whole window are sorted by `sort` (the latest request, the spend or the model calls, ' +
      'descending or ascending; latest first by default, ties by `id`), and at most `limit` of ' +
      'them (100 by default, at most 200) are listed; `truncated` says whether more exist, and ' +
      '`nextCursor`, sent back as `cursor` with the same window, budget and sort, reads the page ' +
      "after them over the first page's window; a later page leaves out `totals`, " +
      '`withoutSession` and `daily`, and costs one ADAS query, two with the MCP count. With `costObject` and ' +
      '`policy` (a `budgets` entry of `GET /user/limits`), every figure is narrowed to the model ' +
      'calls that budget paid for; with `budget` instead (the instance id of a `budgets` entry of ' +
      '`GET /user/budgets`), whatever policy it had at the time. ' +
      "The BFF forwards the caller's session access token to ADAS, " +
      "and every query keeps only the caller's own rows (`user_hash = caller.user_hash`). Without " +
      'the session columns in DIAL Analytics the answer is `sessions_unsupported`; when ADAS ' +
      'cannot answer, the response is still `200`, with `available: false` and a `reason`. Not ' +
      'cached.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Sessions (`available: true`), or why they are not available (`available: false` with `reason`)',
    type: UserUsageSessionsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Neither or both of `period` and `date`; a repeated or unknown `period`; a repeated, ' +
      'malformed, impossible, future `date` or one before the first day of the previous UTC ' +
      'month; only one of `costObject` and `policy`, `budget` with either of them, an empty or ' +
      'over-long one; a `limit` that is not an integer from 1 to 200; an unknown `sort`; a ' +
      '`cursor` that is not a `nextCursor` of this route, or one of another window, budget or ' +
      'sort; or an unexpected query parameter',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  getUserUsageSessions(
    @Req() req: HttpRequest,
    @Query() query: GetUserUsageSessionsQueryDto,
  ): Promise<UserUsageSessionsResponseDto> {
    const { at } = req.user as SessionUser;
    const { period, date, sort, limit, cursor } = query;
    return this.usageSessionsService.getUsageSessions(
      at,
      toSpan(period, date),
      toBudgetRequest(query),
      /* The DTO has decoded the cursor once already, so this decode succeeds. */
      { sort, limit, cursor: decodeSessionsCursor(cursor) },
    );
  }
}
