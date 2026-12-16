import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsString,
  MaxLength,
} from 'class-validator';
import { IsPlainDialResourceId } from '../../common/validators/dial-resource-id.validator';
import { ResourceAccess } from '../types/resource-access.enum';

/* Bounds the id the route accepts; DIAL Core resource paths stay far below it. */
export const CONSENT_APP_ID_MAX_LENGTH = 1024;

export class GetResourceConsentParamsDto {
  @ApiProperty({
    description:
      'Id of the application whose consent is read or written. Slash-separated ' +
      'paths must be percent-encoded in the URL (%2F).',
    example:
      'applications%2Fpublic%2Fpg%2Ftest%2Froman%2Fscheduling-assistant__1.0.0',
    maxLength: CONSENT_APP_ID_MAX_LENGTH,
  })
  @IsString()
  @MaxLength(CONSENT_APP_ID_MAX_LENGTH)
  @IsPlainDialResourceId()
  appId!: string;
}

export class GrantResourceConsentDto {
  @ApiProperty({
    description:
      "Rights to consent to on the application's star (`*`): everything the user can reach, with the user's rights, limited to these.",
    enum: ResourceAccess,
    enumName: 'ResourceAccess',
    isArray: true,
    example: [ResourceAccess.Read, ResourceAccess.Write],
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(ResourceAccess, { each: true })
  access!: ResourceAccess[];
}

export class ResourceConsentEntryDto {
  @ApiProperty({
    description:
      'The entry: `*` for the star, otherwise a declared resource or folder URL.',
    example: '*',
  })
  url!: string;

  @ApiProperty({
    description: 'Rights the application declares for this entry.',
    enum: ResourceAccess,
    enumName: 'ResourceAccess',
    isArray: true,
    example: [ResourceAccess.Read, ResourceAccess.Write],
  })
  access!: ResourceAccess[];

  @ApiProperty({
    description: 'Rights the calling user has consented to.',
    enum: ResourceAccess,
    enumName: 'ResourceAccess',
    isArray: true,
    example: [ResourceAccess.Read],
  })
  consented!: ResourceAccess[];

  @ApiProperty({
    description:
      "Rights the application actually gets: the administrator's approval or the user's consent, within the declared ones.",
    enum: ResourceAccess,
    enumName: 'ResourceAccess',
    isArray: true,
    example: [ResourceAccess.Read],
  })
  covered!: ResourceAccess[];

  @ApiPropertyOptional({
    description: 'Whether the application declares the entry `required`.',
    example: false,
  })
  required?: boolean;
}

export class ResourceConsentStatusDto {
  @ApiProperty({
    description:
      "Whether an administrator approved the application's resource dependencies.",
    example: false,
  })
  adminConsented!: boolean;

  @ApiProperty({
    description:
      'One entry per declared resource dependency, and one for a consented star the list does not declare.',
    type: [ResourceConsentEntryDto],
  })
  entries!: ResourceConsentEntryDto[];
}

export class ResourceConsentDocumentDto {
  @ApiProperty({
    description:
      'Whether the deployment consent (`features.consentRequired`) is accepted or not required.',
    example: true,
  })
  accepted!: boolean;

  @ApiProperty({
    description:
      "The calling user's resource-consent status for the application.",
    type: ResourceConsentStatusDto,
  })
  resourceConsentStatus!: ResourceConsentStatusDto;
}
