import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import { FeatureGuard } from '../app-config/feature-flags/feature.guard';
import { RequireFeature } from '../app-config/feature-flags/require-feature.decorator';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  describeErrorForLog,
  redactStackForLog,
} from '../common/utils/log-safe';
import { SSE_DRAIN_TIMEOUT_MS, SseDrainResult } from '../common/utils/sse';
import {
  createSseSink,
  setResponseHeader,
  setResponseStatus,
  type HttpRequest,
  type HttpResponse,
} from '../http';
import {
  SseSubscriptionKind,
  trackSseSubscription,
} from '../telemetry/runtime-metrics';
import { ClientChannelService } from './client-channel.service';
import {
  assertValidChannelId,
  assertValidOptionalChannelId,
} from './client-channel.utils';
import { ReportClientChannelDto } from './dto/report-client-channel.dto';

const CHANNEL_ID_HEADER = 'x-dial-client-channel-id';

@ApiTags('client-channel')
@Controller({ path: 'client-channel', version: '1' })
export class ClientChannelController {
  private readonly logger = new Logger(ClientChannelController.name);

  constructor(private readonly clientChannelService: ClientChannelService) {}

  @Post('subscribe')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @HttpCode(200)
  @ApiOperation({
    operationId: 'subscribeClientChannel',
    summary: 'Subscribe to the DIAL Core client channel',
    description:
      "Opens an SSE stream proxying DIAL Core's client-channel RPC events " +
      '(e.g. `toolset/signin`) for the authenticated session. Relays the ' +
      'upstream stream without buffering and echoes the assigned ' +
      'X-DIAL-CLIENT-CHANNEL-ID response header. Send the same header on ' +
      'reconnect to resume an existing channel.',
  })
  @ApiHeader({
    name: CHANNEL_ID_HEADER,
    required: false,
    description: 'Existing channel id — send only when reconnecting.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'SSE stream of client-channel RPC events',
  })
  @ApiResponse({
    status: 400,
    description: 'The reconnect channel id header is present but invalid',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'The liveChatInteraction feature is not enabled for this user',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core rejected or failed the subscription',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unreachable' })
  async subscribe(
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
    @Headers(CHANNEL_ID_HEADER) reconnectChannelId: string | undefined,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    const validReconnectChannelId =
      assertValidOptionalChannelId(reconnectChannelId);
    const sink = createSseSink(res);
    const abortController = new AbortController();
    const finishSubscription = trackSseSubscription(
      SseSubscriptionKind.ClientChannel,
    );

    let isClientAborted = false;
    let isReaderReleased = false;
    let activeChannelId = validReconnectChannelId;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    const handleClose = () => {
      isClientAborted = true;
      abortController.abort();
      this.logger.debug(
        `Client-channel browser connection closed — channel: ${activeChannelId ?? 'pending'}, upstream abort signalled: ${abortController.signal.aborted}`,
      );
      if (reader && !isReaderReleased) {
        void reader.cancel().catch(() => undefined);
      }
    };
    const offClose = sink.onClose(handleClose);

    try {
      this.logger.debug('[timing] subscribe request received by BFF');
      const { stream, channelId } = await this.clientChannelService.subscribe(
        at,
        validReconnectChannelId,
        abortController.signal,
      );
      activeChannelId = channelId;
      this.logger.debug(
        `[timing] subscribe request headers about to flush — channelId: ${channelId}`,
      );

      if (isClientAborted) {
        await stream.cancel().catch(() => undefined);
        this.logger.debug(
          `Client-channel late subscription cleanup finished — channel: ${channelId}`,
        );
        return;
      }

      setResponseHeader(res, CHANNEL_ID_HEADER, channelId);
      sink.start();

      reader = stream.getReader();

      try {
        while (true) {
          if (isClientAborted) break;

          const { done, value } = await reader.read();
          if (done) {
            this.logger.debug(
              `Client-channel upstream reader finished — channel: ${channelId}, client aborted: ${isClientAborted}`,
            );
            break;
          }

          const { needsDrain } = sink.write(value);
          if (needsDrain) {
            const outcome = await sink.waitForDrain(
              abortController.signal,
              SSE_DRAIN_TIMEOUT_MS,
            );
            if (outcome === SseDrainResult.Timeout) {
              this.logger.debug(
                `Client-channel SSE drain timed out — channel: ${channelId}, cancelling upstream reader`,
              );
              isClientAborted = true;
              void reader.cancel().catch(() => undefined);
              break;
            }
            if (outcome === SseDrainResult.Aborted) break;
          }
        }
      } catch (err) {
        if (!isClientAborted) {
          this.logger.error(
            `Error while relaying client-channel events to browser: ${describeErrorForLog(err)}`,
            redactStackForLog(err),
          );
        }
      } finally {
        isReaderReleased = true;
        reader.releaseLock();
        sink.finish(false);
      }
    } finally {
      offClose();
      finishSubscription();
      this.logger.debug(
        `Client-channel SSE relay cleanup finished — channel: ${activeChannelId ?? 'pending'}, client aborted: ${isClientAborted}, upstream abort signalled: ${abortController.signal.aborted}, reader released: ${isReaderReleased}, response ended: ${sink.isEnded}, response destroyed: ${sink.isDestroyed}`,
      );
    }
  }

  @Post('report')
  @UseGuards(FeatureGuard)
  @RequireFeature(FeatureKey.LiveChatInteraction)
  @HttpCode(200)
  @ApiOperation({
    operationId: 'reportClientChannel',
    summary: 'Report an RPC response on the client channel',
    description:
      'Forwards a `{ id, result }` RPC response (e.g. a toolset sign-in ' +
      'success/denial) to DIAL Core for the given channel, so Core can ' +
      'resume or terminate the blocked tool call.',
  })
  @ApiHeader({
    name: CHANNEL_ID_HEADER,
    required: true,
    description: 'The active client channel id.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, description: 'Report accepted' })
  @ApiResponse({
    status: 400,
    description: 'Missing/invalid channel id header or malformed body',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'The liveChatInteraction feature is not enabled for this user',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  async report(
    @Req() req: HttpRequest,
    @Headers(CHANNEL_ID_HEADER) channelId: string | undefined,
    @Body() body: ReportClientChannelDto,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    const validChannelId = assertValidChannelId(channelId);
    await this.clientChannelService.report(at, validChannelId, body);
  }

  /*
   * Deliberately not gated by @RequireFeature: a client that already has a
   * channel open must always be able to tear it down (e.g. the flag flips
   * off mid-session, or the user logs out), even if the feature is
   * currently disabled or role-restricted for this user.
   */
  @Post('unsubscribe')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'unsubscribeClientChannel',
    summary: 'Unsubscribe from the client channel',
    description:
      'Closes the given client channel on DIAL Core and returns its HTTP ' +
      'status unchanged with an empty body, including 404 for an already-gone ' +
      'channel. Returns 503 if Core cannot be reached.',
  })
  @ApiHeader({
    name: CHANNEL_ID_HEADER,
    required: true,
    description: 'The active client channel id to close.',
  })
  @ApiResponse({ status: 200, description: 'Unsubscribed successfully' })
  @ApiResponse({ status: 204, description: 'DIAL Core returned no content' })
  @ApiResponse({
    status: 400,
    description:
      'Missing or invalid channel id header, or Core rejected the request',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'DIAL Core denied access' })
  @ApiResponse({ status: 404, description: 'DIAL Core channel does not exist' })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded' })
  @ApiResponse({
    status: 500,
    description: 'DIAL Core returned a server error',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned a gateway error',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unavailable' })
  @ApiResponse({
    status: 'default',
    description: 'HTTP status returned by DIAL Core, with an empty body',
  })
  async unsubscribe(
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
    @Headers(CHANNEL_ID_HEADER) channelId: string | undefined,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    const validChannelId = assertValidChannelId(channelId);
    const status = await this.clientChannelService.unsubscribe(
      at,
      validChannelId,
    );
    setResponseStatus(res, status);
  }
}
