import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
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
import { ExternalServiceDefinitionBodyDto } from './dto/external-service-definition.dto';
import {
  ApplicationExternalServiceDto,
  ExternalServiceAuthResultDto,
  ExternalServiceLogoutBodyDto,
  ExternalServiceSigninBodyDto,
  GetExternalServiceResponseDto,
} from './dto/external-service.dto';
import {
  ExternalServiceDefinitionParamsDto,
  GetExternalServiceDto,
  ListExternalServicesDto,
} from './dto/get-external-service.dto';
import { ExternalServicesService } from './external-services.service';

@ApiTags('external-services')
@Controller({ path: 'external-services', version: '1' })
export class ExternalServicesController {
  constructor(
    private readonly externalServicesService: ExternalServicesService,
  ) {}

  @Get(':appId')
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @ApiOperation({
    summary: 'List application external-service authentication metadata',
    description:
      'Reads the accessible application through DIAL Core, including inline services. Returns only public OAuth configuration and credential statuses; never secrets. Not cached so login/logout changes are immediately visible.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'External services, or an empty list when none are configured',
    type: [ApplicationExternalServiceDto],
  })
  @ApiResponse({ status: 400, description: 'Invalid application identifier' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({
    status: 403,
    description:
      'No access to the application or liveChatInteraction is disabled',
  })
  @ApiResponse({ status: 404, description: 'Application not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an invalid response',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core unavailable' })
  listExternalServices(
    @Req() req: HttpRequest,
    @Param() params: ListExternalServicesDto,
  ): Promise<ApplicationExternalServiceDto[]> {
    const { at } = req.user as SessionUser;
    return this.externalServicesService.listExternalServices(at, params.appId);
  }

  @Get(':appId/:serviceId')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @ApiOperation({
    operationId: 'getExternalService',
    summary: 'Get application external-service metadata',
    description:
      "Returns an application external service's display metadata and " +
      'authentication type by proxying DIAL Core ' +
      '(GET /v1/applications/{appId}/external-services/{id}) using the ' +
      "caller's session access token.",
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved external-service metadata',
    type: GetExternalServiceResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid appId or serviceId — disallowed characters',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller lacks permission, or the liveChatInteraction feature is not enabled',
  })
  @ApiResponse({ status: 404, description: 'External service not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  getExternalService(
    @Req() req: HttpRequest,
    @Param() params: GetExternalServiceDto,
  ): Promise<GetExternalServiceResponseDto> {
    const { at } = req.user as SessionUser;
    return this.externalServicesService.getExternalService(
      at,
      params.appId,
      params.serviceId,
    );
  }

  @Post(':appId/:serviceId/signin')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @HttpCode(200)
  @ApiOperation({
    operationId: 'signInExternalService',
    summary: 'Submit external-service credentials',
    description:
      'Submits API key or OAuth authorization-code credentials for an ' +
      'application external service by proxying DIAL Core ' +
      '(POST /v1/ops/external-service/signin). Credential payloads are never logged.',
  })
  @ApiBody({ type: ExternalServiceSigninBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Credentials submitted successfully',
    type: ExternalServiceAuthResultDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid path segments or body' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller lacks permission, or the liveChatInteraction feature is not enabled',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response or rejected sign-in',
  })
  async signIn(
    @Req() req: HttpRequest,
    @Param() params: GetExternalServiceDto,
    @Body() body: ExternalServiceSigninBodyDto,
  ): Promise<ExternalServiceAuthResultDto> {
    const { at } = req.user as SessionUser;
    await this.externalServicesService.signIn(
      at,
      params.appId,
      params.serviceId,
      body,
    );
    return { success: true };
  }

  @Post(':appId/:serviceId/signout')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @HttpCode(200)
  @ApiOperation({
    operationId: 'signOutExternalService',
    summary: 'Revoke external-service credentials',
    description:
      "Revokes an application external service's credentials by proxying " +
      'DIAL Core (POST /v1/ops/external-service/signout). A Core 404 ' +
      '(nothing to revoke) is treated as idempotent success.',
  })
  @ApiBody({ type: ExternalServiceLogoutBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Credentials revoked successfully',
    type: ExternalServiceAuthResultDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid path segments or body' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller lacks permission, or the liveChatInteraction feature is not enabled',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  async signOut(
    @Req() req: HttpRequest,
    @Param() params: GetExternalServiceDto,
    @Body() body: ExternalServiceLogoutBodyDto,
  ): Promise<ExternalServiceAuthResultDto> {
    const { at } = req.user as SessionUser;
    await this.externalServicesService.signOut(
      at,
      params.appId,
      params.serviceId,
      body,
    );
    return { success: true };
  }

  @Put(':appId/:serviceId')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @HttpCode(200)
  @ApiOperation({
    operationId: 'putExternalService',
    summary: 'Declare an application external service',
    description:
      'Declares or replaces one external service on an application the caller may edit, by ' +
      'proxying DIAL Core (PUT /v1/applications/{appId}/external-services/{id}). An API_KEY ' +
      "service carries only the header name — each person's key is signed in separately; an " +
      'OAUTH service carries its client settings. The client secret is never logged or returned.',
  })
  @ApiBody({ type: ExternalServiceDefinitionBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'The declared service, secrets stripped',
    type: GetExternalServiceResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid path segments or body' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller may not edit the application, or the liveChatInteraction feature is not enabled',
  })
  @ApiResponse({ status: 404, description: 'Application not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core unavailable' })
  putExternalService(
    @Req() req: HttpRequest,
    @Param() params: ExternalServiceDefinitionParamsDto,
    @Body() body: ExternalServiceDefinitionBodyDto,
  ): Promise<GetExternalServiceResponseDto> {
    const { at } = req.user as SessionUser;
    return this.externalServicesService.putExternalService(
      at,
      params.appId,
      params.serviceId,
      body,
    );
  }

  @Delete(':appId/:serviceId')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteExternalService',
    summary: 'Remove an application external service',
    description:
      'Removes one external service from an application the caller may edit, by proxying DIAL ' +
      'Core (DELETE /v1/applications/{appId}/external-services/{id}); Core purges its ' +
      'application-level credentials with it. Removing a service that is already gone succeeds.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 204, description: 'External service removed' })
  @ApiResponse({ status: 400, description: 'Invalid path segments' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller may not edit the application, or the liveChatInteraction feature is not enabled',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core unavailable' })
  async deleteExternalService(
    @Req() req: HttpRequest,
    @Param() params: ExternalServiceDefinitionParamsDto,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    await this.externalServicesService.deleteExternalService(
      at,
      params.appId,
      params.serviceId,
    );
  }
}
