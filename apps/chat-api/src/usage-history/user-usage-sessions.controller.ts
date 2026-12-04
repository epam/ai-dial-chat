import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { SessionUser } from '../auth/session/session.types';
import { GetUserUsageSessionsQueryDto } from './dto/get-user-usage-sessions-query.dto';
import { UserUsageSessionsResponseDto } from './dto/user-usage-sessions-response.dto';
import { UsageSessionsService } from './usage-sessions.service';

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
      "Get the caller's own sessions for the current UTC day, week or month",
    description:
      "Returns the signed-in user's sessions from DIAL Analytics (ADAS) for the current UTC day, " +
      'ISO week (Monday start) or month, from its start to the request time: a chat conversation ' +
      "or a coding-agent session, keyed by the client's own session id from the " +
      '`usage_client_identity` enrichment of the recommended ADAS catalog. Each session has its ' +
      'first and latest request, turns, model calls and spend; the window has totals over every ' +
      'session, the calls without a session id, and the distinct sessions per UTC date. A ' +
      'session counts the priced model calls at every depth of the call chain (`deployment_price`), ' +
      'so its figures differ from the usage history, which counts root spans. At most the 100 ' +
      'latest sessions are listed, and `truncated` says whether more exist. With `costObject` and ' +
      '`policy` (a `budgets` entry of `GET /user/limits`), every figure is narrowed to the model ' +
      "calls that budget paid for. The BFF forwards the caller's session access token to ADAS, " +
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
      'Missing, repeated or unknown `period`, only one of `costObject` and `policy`, an empty or ' +
      'over-long one, or an unexpected query parameter',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  getUserUsageSessions(
    @Req() req: Request,
    @Query() query: GetUserUsageSessionsQueryDto,
  ): Promise<UserUsageSessionsResponseDto> {
    const { at } = req.user as SessionUser;
    const { period, costObject, policy } = query;
    /* The DTO validates both budget parameters as soon as either is present. */
    const budget =
      costObject !== undefined && policy !== undefined
        ? { costObject, policy }
        : undefined;
    return this.usageSessionsService.getUsageSessions(at, period, budget);
  }
}
