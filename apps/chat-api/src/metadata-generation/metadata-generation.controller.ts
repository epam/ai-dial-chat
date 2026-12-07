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
import type { Request, Response } from 'express';
import type { SessionUser } from '../auth/session/session.types';
import {
  ApiBudgetHeader,
  assertValidOptionalBudget,
  BUDGET_HEADER,
} from '../common/utils/budget-header';
import { createDisconnectSignal } from '../common/utils/request-abort';
import {
  GenerateDescriptionRequestDto,
  GeneratedDescriptionDto,
} from './dto/generate-description.dto';
import {
  GenerateIconRequestDto,
  GeneratedIconDto,
} from './dto/generate-icon.dto';
import { MetadataGenerationService } from './metadata-generation.service';

@ApiTags('metadata-generation')
@Controller({ path: 'metadata-generation', version: '1' })
export class MetadataGenerationController {
  constructor(private readonly service: MetadataGenerationService) {}

  @Post('description')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Generate a Description from entity metadata',
    description:
      'Writes a short Description from the entity name and tags sent in the body, using the utility model and the caller credentials. Reads and saves no entity and caches nothing.',
  })
  @ApiBudgetHeader()
  @ApiResponse({
    status: 200,
    type: GeneratedDescriptionDto,
    description: 'Generated single-line Description',
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, unknown or unsupported entity type, blank name, over-limit field or invalid X-DIAL-BUDGET header',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'CSRF or model permission denied',
  })
  @ApiResponse({
    status: 429,
    description: 'DIAL Core quota or rate limit exceeded',
  })
  @ApiResponse({
    status: 502,
    description: 'Upstream failure or unusable output',
  })
  @ApiResponse({
    status: 503,
    description:
      'Utility model unconfigured, network unavailable or 30-second deadline exceeded',
  })
  async generateDescription(
    @Body() dto: GenerateDescriptionRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers(BUDGET_HEADER) budgetHeader: string | string[] | undefined,
  ): Promise<GeneratedDescriptionDto> {
    const budget = assertValidOptionalBudget(budgetHeader);
    const { signal, dispose } = createDisconnectSignal(req, res);
    try {
      return await this.service.generateDescription(
        dto,
        req.user as SessionUser | undefined,
        signal,
        budget,
      );
    } finally {
      dispose();
    }
  }

  @Post('icon')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Generate an icon from entity metadata',
    description:
      'Generates an icon from the entity name, description and tags sent in the body and writes it as a new file in the caller bucket. Uses the image model when configured, with an SVG from the utility model as fallback. Changes no entity and caches nothing.',
  })
  @ApiBudgetHeader()
  @ApiResponse({
    status: 200,
    type: GeneratedIconDto,
    description: 'DIAL file reference of the newly written icon',
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body, unsupported entity type (prompts and skills have no icon), blank name, over-limit field or invalid X-DIAL-BUDGET header',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'CSRF or model permission denied',
  })
  @ApiResponse({
    status: 429,
    description: 'DIAL Core quota or rate limit exceeded',
  })
  @ApiResponse({
    status: 502,
    description:
      'Upstream or storage failure, or no usable icon from any route',
  })
  @ApiResponse({
    status: 503,
    description:
      'Utility model unconfigured, network unavailable or 90-second deadline exceeded',
  })
  async generateIcon(
    @Body() dto: GenerateIconRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Headers(BUDGET_HEADER) budgetHeader: string | string[] | undefined,
  ): Promise<GeneratedIconDto> {
    const budget = assertValidOptionalBudget(budgetHeader);
    const { signal, dispose } = createDisconnectSignal(req, res);
    try {
      return await this.service.generateIcon(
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
