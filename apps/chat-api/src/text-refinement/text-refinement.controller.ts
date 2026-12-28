import {
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import {
  ApiBudgetHeader,
  assertValidOptionalBudget,
  BUDGET_HEADER,
} from '../common/utils/budget-header';
import {
  watchResponseDisconnect,
  type HttpRequest,
  type HttpResponse,
} from '../http';
import {
  RefineTextRequestDto,
  RefineTextResponseDto,
} from './dto/refine-text.dto';
import { TextRefinementService } from './text-refinement.service';

@ApiTags('text-refinement')
@Controller({ path: 'text-refinement', version: '1' })
export class TextRefinementController {
  constructor(private readonly service: TextRefinementService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Refine an authoring draft',
    description:
      'Rewrite one field using a server-owned prompt and the caller credentials. Does not save or cache drafts. Scheduled-task purposes require scheduled-task access.',
  })
  @ApiBudgetHeader()
  @ApiResponse({
    status: 200,
    type: RefineTextResponseDto,
    description: 'Complete refined text',
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid purpose, text, length, unknown body fields or X-DIAL-BUDGET header',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'CSRF, feature or model permission denied',
  })
  @ApiResponse({
    status: 413,
    description: 'Global request body limit exceeded',
  })
  @ApiResponse({
    status: 429,
    description: 'DIAL Core quota or rate limit exceeded',
  })
  @ApiResponse({
    status: 502,
    description: 'Upstream failure or invalid/incomplete output',
  })
  @ApiResponse({
    status: 503,
    description:
      'Model unconfigured, network unavailable or deadline exceeded (120 seconds for project instructions, 30 seconds otherwise)',
  })
  async refineText(
    @Body() dto: RefineTextRequestDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
    @Headers(BUDGET_HEADER) budgetHeader: string | string[] | undefined,
  ): Promise<RefineTextResponseDto> {
    const budget = assertValidOptionalBudget(budgetHeader);
    const { signal, dispose } = watchResponseDisconnect(req, res);
    try {
      return await this.service.refineText(
        dto,
        req.user as SessionUser | undefined,
        signal,
        budget,
      );
    } finally {
      dispose();
    }
  }
}
