import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import { FeatureGuard } from '../app-config/feature-flags/feature.guard';
import { RequireFeature } from '../app-config/feature-flags/require-feature.decorator';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import { type HttpRequest } from '../http';
import { ConsentService } from './consent.service';
import {
  GetResourceConsentParamsDto,
  GrantResourceConsentDto,
  ResourceConsentDocumentDto,
} from './dto/resource-consent.dto';

@ApiTags('consent')
@Controller({ path: 'consent', version: '1' })
@UseGuards(FeatureGuard)
@RequireFeature(FeatureKey.LiveChatInteraction)
export class ConsentController {
  constructor(private readonly consentService: ConsentService) {}

  @Get(':appId')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: "Read the user's resource-consent status of an application",
    description:
      "Proxies DIAL Core's `GET /v1/consent/{id}` with the user's token and returns the deployment consent flag and the resource-consent status. Not cached: the user can change a consent from another tab at once.",
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'The consent document',
    type: ResourceConsentDocumentDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid application identifier' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({
    status: 403,
    description:
      'liveChatInteraction is disabled, or DIAL Core refuses the user',
  })
  @ApiResponse({ status: 404, description: 'Application not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core failed or returned no document',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core unavailable' })
  getResourceConsent(
    @Req() req: HttpRequest,
    @Param() params: GetResourceConsentParamsDto,
  ): Promise<ResourceConsentDocumentDto> {
    const { at } = req.user as SessionUser;
    return this.consentService.getResourceConsent(at, params.appId);
  }

  @Post(':appId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: "Consent to an application's star",
    description:
      "Records the user's consent to the application's star (`*`) with the given rights, through DIAL Core's `POST /v1/consent/{id}` with the user's token. Only the star is posted.",
  })
  @ApiBody({ type: GrantResourceConsentDto })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 204, description: 'Consent recorded' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid application identifier or body, or DIAL Core rejected the rights',
  })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({
    status: 403,
    description:
      'liveChatInteraction is disabled, CSRF check failed, or DIAL Core refuses the consent',
  })
  @ApiResponse({ status: 404, description: 'Application not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core failed' })
  @ApiResponse({ status: 503, description: 'DIAL Core unavailable' })
  grantResourceConsent(
    @Req() req: HttpRequest,
    @Param() params: GetResourceConsentParamsDto,
    @Body() body: GrantResourceConsentDto,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    return this.consentService.grantResourceConsent(
      at,
      params.appId,
      body.access,
    );
  }
}
