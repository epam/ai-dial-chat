import { Body, Controller, Headers, Post, Req } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  ApiBudgetHeader,
  assertValidOptionalBudget,
  BUDGET_HEADER,
} from '../common/utils/budget-header';
import { type HttpRequest } from '../http';
import { ChatCompletionResponseDto } from '../openapi/openapi-response.dto';
import { ChatService } from './chat.service';
import { ChatCompletionDto } from './dto/chat-completion.dto';

@ApiTags('chat')
@Controller({ path: 'chat', version: '1' })
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('completions')
  @ApiOperation({ summary: 'Send a chat completion request to DIAL Core' })
  @ApiBody({ type: ChatCompletionDto })
  @ApiBudgetHeader()
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Chat completion response from DIAL Core',
    type: ChatCompletionResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request body or X-DIAL-BUDGET header',
  })
  @ApiResponse({ status: 404, description: 'Deployment not found' })
  @ApiResponse({
    status: 502,
    description: 'Unexpected response from DIAL Core',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unreachable' })
  sendCompletion(
    @Req() req: HttpRequest,
    @Body() dto: ChatCompletionDto,
    @Headers(BUDGET_HEADER) budgetHeader: string | string[] | undefined,
  ) {
    const { at } = req.user as SessionUser;
    return this.chatService.sendCompletion(
      dto,
      at,
      assertValidOptionalBudget(budgetHeader),
    );
  }
}
