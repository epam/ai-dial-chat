import { Controller, Get, Header, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import { UserBudgetsResponseDto } from './dto/user-budgets-response.dto';
import { UserBudgetsService } from './user-budgets.service';

@ApiTags('user')
@Controller({ path: 'user', version: '1' })
export class UserBudgetsController {
  constructor(private readonly userBudgetsService: UserBudgetsService) {}

  @Get('budgets')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'getUserBudgets',
    summary: 'List the spending budgets the signed-in user holds',
    description:
      'Returns every budget instance the caller can indicate to DIAL Core with the `X-DIAL-BUDGET` ' +
      "header, with its caps and current spend, the caller's default budget, and DIAL Core's " +
      'budget-selection flags. Values are forwarded from DIAL Core as received: nothing is filtered, ' +
      're-ordered or reformatted, and `resetsAt` is passed through unchanged. A window `total` at or ' +
      'above 2^53 is the unlimited sentinel. Answers an empty `budgets` list when DIAL Core has ' +
      "spending limits off. Proxies GET /v1/user/budgets using the caller's session access token. " +
      'Not cached — every request hits DIAL Core for real-time spend.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the budgets the user holds',
    type: UserBudgetsResponseDto,
  })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  getUserBudgets(@Req() req: Request): Promise<UserBudgetsResponseDto> {
    const { at } = req.user as SessionUser;
    return this.userBudgetsService.getUserBudgets(at);
  }
}
