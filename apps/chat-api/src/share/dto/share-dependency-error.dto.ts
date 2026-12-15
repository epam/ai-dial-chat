import { UnprocessableEntityException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ShareDependencyErrorCode } from '../types/share-dependency-error-code.enum';

const MESSAGE_BY_CODE: Record<ShareDependencyErrorCode, string> = {
  [ShareDependencyErrorCode.NotFound]:
    'An application the shared item uses no longer exists',
  [ShareDependencyErrorCode.Rejected]:
    'DIAL Core cannot share an application the shared item uses',
};

/**
 * Builds the `422` that names a dependency application which blocks a share link. DIAL Core's own message is never forwarded.
 * @param code - why the link cannot be created
 * @param resourceUrl - DIAL Core resource url of the dependency application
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

/** `422` body of `POST /api/v1/share` when a dependency application blocks the link. */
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
      '`shareDependencyNotFound`: an application the shared item uses no longer exists. `shareDependencyRejected`: DIAL Core refused to share an application the shared item uses, for example because its schema names a file outside the sharer’s bucket.',
  })
  code!: ShareDependencyErrorCode;

  @ApiPropertyOptional({
    description: 'DIAL Core resource url of the dependency application.',
    example: 'applications/bucket-1/Helper__1.0.0',
  })
  resourceUrl?: string;
}
