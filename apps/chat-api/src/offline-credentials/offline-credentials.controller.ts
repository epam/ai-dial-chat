import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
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
import {
  GetOfflineCredentialsResponseDto,
  OfflineCredentialsAuthResultDto,
  OfflineCredentialsSigninBodyDto,
} from './dto/offline-credentials.dto';
import { OfflineCredentialsService } from './offline-credentials.service';

/*
 * `@UseGuards(FeatureGuard)`/`@RequireFeature(...)` are applied per-handler
 * rather than at the class level: `FeatureGuard` reads metadata via
 * `Reflector.get(FEATURE_KEY_METADATA, executionContext.getHandler())`,
 * which only inspects the specific route-handler function
 * (`SetMetadata`'s method-decorator branch writes to `descriptor.value`).
 * A class-level `@RequireFeature` writes metadata onto the controller class
 * constructor instead, which `getHandler()` never sees, so the guard
 * silently no-ops (confirmed empirically against this exact `FeatureGuard`
 * implementation). Per-handler placement (mirroring
 * `ExternalServicesController`) is required for the flag to actually gate
 * these routes.
 */
@ApiTags('offline-credentials')
@Controller({ path: 'offline-credentials', version: '1' })
export class OfflineCredentialsController {
  constructor(
    private readonly offlineCredentialsService: OfflineCredentialsService,
  ) {}

  @Get()
  @UseGuards(FeatureGuard)
  @RequireFeature(
    FeatureKey.ScheduledTasksEnabled,
    FeatureKey.LiveChatInteraction,
  )
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'getOfflineCredentials',
    summary: 'Get offline-credentials status',
    description:
      "Returns the session user's offline-credentials consent status by " +
      'proxying DIAL Core (GET /v1/user/offline-credentials). Never cached.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved offline-credentials status',
    type: GetOfflineCredentialsResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller lacks permission, or neither scheduledTasksEnabled nor liveChatInteraction is enabled',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unreachable' })
  getOfflineCredentials(
    @Req() req: HttpRequest,
  ): Promise<GetOfflineCredentialsResponseDto> {
    const { at } = req.user as SessionUser;
    return this.offlineCredentialsService.getOfflineCredentialsStatus(at);
  }

  @Post('signin')
  @UseGuards(FeatureGuard)
  @RequireFeature(
    FeatureKey.ScheduledTasksEnabled,
    FeatureKey.LiveChatInteraction,
  )
  @HttpCode(200)
  @ApiOperation({
    operationId: 'signInOfflineCredentials',
    summary: 'Submit offline-credentials OAuth authorization code',
    description:
      'Submits the OAuth authorization code obtained from the ' +
      'offline-credentials consent popup by proxying DIAL Core ' +
      '(POST /v1/user/offline-credentials/signin). The authorization code ' +
      'is never logged.',
  })
  @ApiBody({ type: OfflineCredentialsSigninBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Signed in successfully',
    type: OfflineCredentialsAuthResultDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid body, or redirectUri is not allowlisted',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller lacks permission, or neither scheduledTasksEnabled nor liveChatInteraction is enabled',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response or rejected sign-in',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unreachable' })
  async signIn(
    @Req() req: HttpRequest,
    @Body() body: OfflineCredentialsSigninBodyDto,
  ): Promise<OfflineCredentialsAuthResultDto> {
    const { at } = req.user as SessionUser;
    await this.offlineCredentialsService.signIn(at, body);
    return { success: true };
  }

  @Post('signout')
  @UseGuards(FeatureGuard)
  @RequireFeature(
    FeatureKey.ScheduledTasksEnabled,
    FeatureKey.LiveChatInteraction,
  )
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'signOutOfflineCredentials',
    summary: 'Sign out offline credentials',
    description:
      "Revokes the session user's stored offline-credentials grant by " +
      'proxying DIAL Core (POST /v1/user/offline-credentials/signout). A ' +
      'Core 200 false or 404 is treated as idempotent success — there was ' +
      'no grant left to revoke. The authorization token is never logged.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Signed out successfully (including idempotent Core 200 false or 404)',
    type: OfflineCredentialsAuthResultDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      'Caller lacks permission, or neither scheduledTasksEnabled nor liveChatInteraction is enabled',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unreachable' })
  async signOut(
    @Req() req: HttpRequest,
  ): Promise<OfflineCredentialsAuthResultDto> {
    const { at } = req.user as SessionUser;
    await this.offlineCredentialsService.signOut(at);
    return { success: true };
  }
}
