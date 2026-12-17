import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { ResourceDependencyDto } from '../../publish/dto/resource-dependency.dto';

/** Why a dependency of a shared item was left out of the share link. */
export enum ShareNotSharedReason {
  /** The dependency is in another user's bucket, so the sharer cannot grant access to it. */
  NotOwned = 'notOwned',
  /** The dependency application of a conversation no longer exists, or DIAL Core refuses to share it, so the link leaves it out. */
  Unavailable = 'unavailable',
}

/** A dependency that was not granted by the share link, with the reason. */
export class ShareNotSharedDependencyDto {
  @ApiProperty({ type: ResourceDependencyDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ResourceDependencyDto)
  dependency!: ResourceDependencyDto;

  @ApiProperty({
    enum: ShareNotSharedReason,
    enumName: 'ShareNotSharedReason',
    description:
      '`notOwned`: the dependency is in another user’s bucket, so the sharer cannot grant access to it. `unavailable`: a dependency application of a conversation no longer exists or DIAL Core refuses to share it, so the link leaves it out, together with what only it refers to.',
    example: ShareNotSharedReason.NotOwned,
  })
  @IsEnum(ShareNotSharedReason)
  reason!: ShareNotSharedReason;
}

/** What a share link grants besides the shared item, and what it does not. */
export class ShareDependenciesDto {
  @ApiProperty({
    description:
      '`false` when the dependencies of an application could not be fully read, so the lists may be incomplete.',
    example: true,
  })
  @IsBoolean()
  isComplete!: boolean;

  @ApiProperty({
    type: [ResourceDependencyDto],
    description:
      'Dependencies in the bucket that owns the item (for a normal share, the sharer’s own) that the invitation covers, in the order they were found.',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ResourceDependencyDto)
  shared!: ResourceDependencyDto[];

  @ApiProperty({
    type: [ShareNotSharedDependencyDto],
    description:
      'Dependencies that were not sent to DIAL Core, each with the reason.',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShareNotSharedDependencyDto)
  notShared!: ShareNotSharedDependencyDto[];

  @ApiPropertyOptional({
    description:
      '`true` when `shared` holds an application whose own dependencies were not read, so they are not granted: every application of an application share, a second-level application of a conversation share.',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  hasUnexpandedApplications?: boolean;
}
