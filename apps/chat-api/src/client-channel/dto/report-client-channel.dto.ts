import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, Matches, MaxLength } from 'class-validator';

/*
 * DIAL Core's RpcRequest/RpcResponse `id` field is an opaque, untyped JSON
 * node in the client-channel OpenAPI schema — this allowlist is chat-api's
 * own trust boundary for it, since the value is echoed back to Core and may
 * end up in log lines. For a `toolset/signin`/`external-service/signin`
 * event the `id` is a percent-encoded resource path (e.g. an application
 * name containing spaces), so `%` must stay in the allowlist to support
 * percent-encoded path segments.
 *
 * A `resource/consent` id is `<asking application id>/<id the application
 * chose>`, the application id percent-encoded: a deep folder with a Cyrillic
 * name (six characters per letter) overflows 256, so the cap is 1024.
 */
export const RPC_ID_PATTERN = /^[\w.%/-]+$/;
export const RPC_ID_MAX_LENGTH = 1024;
const RPC_ID_MESSAGE =
  'Must contain only letters, digits, dashes, underscores, dots, percent signs, and slashes';

export enum ToolsetSigninResult {
  Success = 'success',
  Denied = 'denied',
}

export class ReportClientChannelDto {
  @ApiProperty({
    description: 'The `id` of the RPC request being answered.',
    example: 'a1b2c3d4-e5f6-4789-a012-3456789abcde',
    maxLength: RPC_ID_MAX_LENGTH,
  })
  @IsString()
  @MaxLength(RPC_ID_MAX_LENGTH)
  @Matches(RPC_ID_PATTERN, { message: RPC_ID_MESSAGE })
  id!: string;

  @ApiProperty({
    enum: ToolsetSigninResult,
    example: ToolsetSigninResult.Success,
  })
  @IsEnum(ToolsetSigninResult)
  result!: ToolsetSigninResult;
}
