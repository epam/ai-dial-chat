import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Longest `callbackUrl` the login endpoint accepts. Anything that becomes a callback url, such as a share link a signed-out recipient opens,
 * must stay within it or login answers 400.
 */
export const MAX_CALLBACK_URL_LENGTH = 2048;

export class LoginQueryDto {
  /*
   * Application URL to return to after successful authentication.
   * Detailed origin/scheme validation lives in callback-url.util.ts.
   */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_CALLBACK_URL_LENGTH)
  callbackUrl?: string;
}
