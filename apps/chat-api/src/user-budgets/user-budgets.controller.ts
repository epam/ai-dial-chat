import { Body, Controller, Get, Header, Put, Req } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import { type HttpRequest } from '../http';
import { DefaultBudgetResponseDto } from './dto/default-budget-response.dto';
import { UpdateDefaultBudgetRequestDto } from './dto/update-default-budget-request.dto';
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
  getUserBudgets(@Req() req: HttpRequest): Promise<UserBudgetsResponseDto> {
    const { at } = req.user as SessionUser;
    return this.userBudgetsService.getUserBudgets(at);
  }

  @Put('budgets/default')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'putUserDefaultBudget',
    deprecated: true,
    summary: "Set or clear the signed-in user's default budget",
    description:
      'Deprecated: Chat no longer calls it (its Chats budget is `chat.budget` of the user config); ' +
      'it stays for other hosts. Sets the default budget to the given `<costObject>/<id>`, or clears it when `budget` is `null`. ' +
      "DIAL Core charges the default when a call names no budget and the default lies in the call's " +
      'cost object. The id must be a budget the caller holds; DIAL Core answers 400 otherwise and its ' +
      "message is passed through. Proxies PUT /v1/user/budgets/default using the caller's session " +
      'access token. Returns `{ "budget": null }` when the default is cleared.',
  })
  @ApiBody({ type: UpdateDefaultBudgetRequestDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'The default budget as DIAL Core reports it',
    type: DefaultBudgetResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'The body failed validation, or DIAL Core refused the id (for example "You hold no budget <id>")',
  })
  @ApiResponse({
    status: 403,
    description:
      'DIAL Core accepts only a signed-in user token for this operation',
  })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  putUserDefaultBudget(
    @Req() req: HttpRequest,
    @Body() dto: UpdateDefaultBudgetRequestDto,
  ): Promise<DefaultBudgetResponseDto> {
    const { at } = req.user as SessionUser;
    return this.userBudgetsService.putDefaultBudget(at, dto.budget);
  }
}
