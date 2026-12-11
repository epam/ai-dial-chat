import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import {
  BUCKET_NAME_PATTERN,
  BUCKET_NAME_VALIDATION_MESSAGE,
} from '../../common/validators/bucket-name.pattern';
import { IsDialCorePath } from '../../common/validators/dial-core-path.validator';

/**
 * Query of `GET /api/v1/files/download`. It names a file that already exists,
 * so `path` is checked like DIAL Core checks it (`IsDialCorePath`), not like a
 * name this application writes (`FileParamsDto`, used by the upload).
 */
export class DownloadFileDto {
  @IsString()
  @IsNotEmpty()
  @Matches(BUCKET_NAME_PATTERN, { message: BUCKET_NAME_VALIDATION_MESSAGE })
  @MaxLength(256)
  @ApiProperty({ description: 'DIAL Core bucket name', example: 'my-bucket' })
  bucket!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  @IsDialCorePath()
  @ApiProperty({
    description: 'File path within the bucket (no leading slash, no ..)',
    example: 'folder/file.pdf',
  })
  path!: string;
}
