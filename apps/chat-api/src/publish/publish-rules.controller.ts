import {
  Controller,
  Get,
  HttpCode,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import { FeatureGuard } from '../app-config/feature-flags/feature.guard';
import { ForbidFeature } from '../app-config/feature-flags/forbid-feature.decorator';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import { type HttpRequest } from '../http';
import { GetPublishRulesQueryDto } from './dto/get-publish-rules-query.dto';
import { PublishRulesResultDto } from './dto/publish-rules-result.dto';
import { PublishRulesService } from './publish-rules.service';

/**
 * Controller for reading a destination folder's already-configured DIAL Core
 * publication rules, shared by the conversation and catalog publish flows.
 * Access rules and org units are mutually exclusive, so the endpoint is
 * refused while `features.orgUnitsEnabled` is on for the caller.
 */
@ApiTags('publish')
@Controller({ path: 'publish', version: '1' })
@UseGuards(FeatureGuard)
@ForbidFeature(FeatureKey.OrgUnitsEnabled)
export class PublishRulesController {
  constructor(private readonly publishRulesService: PublishRulesService) {}

  @Get('rules')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'getPublishRules',
    summary: "Get a destination folder's already-configured access rules",
    description:
      "Returns the exact requested folder's own access-restriction rules by proxying DIAL Core's " +
      '`getPublicationRules` — ancestor-folder rules in the underlying response are discarded, never returned. ' +
      'Answers 403 while the `features.orgUnitsEnabled` flag is on: org units replace access rules.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: "The folder's own rules, or an empty array when it has none",
    type: PublishRulesResultDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid folderPath',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'The `features.orgUnitsEnabled` flag is on for the caller, so publication access rules are not available',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description:
      'The session user bucket could not be resolved because DIAL Core is unavailable (raised by session authentication; an unreachable DIAL Core during the call itself is reported as 502)',
  })
  async getRules(
    @Req() req: HttpRequest,
    @Query() { folderPath }: GetPublishRulesQueryDto,
  ): Promise<PublishRulesResultDto> {
    const { at } = req.user as SessionUser;
    const rules = await this.publishRulesService.getRules(at, folderPath);
    return { rules };
  }
}
