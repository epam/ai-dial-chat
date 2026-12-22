import { UnprocessableEntityException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ShareDependencyErrorCode } from '../types/share-dependency-error-code.enum';

const MESSAGE_BY_CODE: Record<ShareDependencyErrorCode, string> = {
  [ShareDependencyErrorCode.NotFound]:
    'An application the shared item uses no longer exists',
  [ShareDependencyErrorCode.Rejected]:
    'DIAL Core cannot share an application the shared item uses',
  [ShareDependencyErrorCode.ApplicationFileRejected]:
    'DIAL Core cannot share the application because a file it uses is public or belongs to another user',
};

/**
 * Builds the `422` that names the application which blocks a share link. DIAL Core's own message is never forwarded.
 * @param code - why the link cannot be created
 * @param resourceUrl - DIAL Core resource url of the application: a dependency, or the shared item for `ApplicationFileRejected`
 */
export const createShareDependencyException = (
  code: ShareDependencyErrorCode,
  resourceUrl: string,
): UnprocessableEntityException =>
  new UnprocessableEntityException({
    statusCode: 422,
    error: 'Unprocessable Entity',
    code,
    message: MESSAGE_BY_CODE[code],
    resourceUrl,
  });

/** `422` body of `POST /api/v1/share` when an application blocks the link of an application share; a conversation leaves such an application out instead. */
export class ShareDependencyErrorDto {
  @ApiProperty({ example: 422 })
  statusCode!: number;

  @ApiProperty({ example: 'Unprocessable Entity' })
  error!: string;

  @ApiProperty({
    example: MESSAGE_BY_CODE[ShareDependencyErrorCode.NotFound],
  })
  message!: string;

  @ApiProperty({
    enum: ShareDependencyErrorCode,
    enumName: 'ShareDependencyErrorCode',
    description:
      '`shareDependencyNotFound`: an application the shared item uses no longer exists. `shareDependencyRejected`: DIAL Core refused to share an application the shared item uses, for example because its schema names a file outside the sharer’s bucket. `shareApplicationFileRejected`: DIAL Core refused to share the application itself because its schema names a file that is public or belongs to another user.',
  })
  code!: ShareDependencyErrorCode;

  @ApiPropertyOptional({
    description:
      'DIAL Core resource url of the application the code is about: a dependency application, or the shared application for `shareApplicationFileRejected`.',
    example: 'applications/bucket-1/Helper__1.0.0',
  })
  resourceUrl?: string;
}
