import { ApiProperty } from '@nestjs/swagger';

/** Whether the session user may request removal of one catalog entity. */
export class UnpublishAccessDto {
  @ApiProperty({
    description:
      'Whether the caller may request removal of this entity: true for an administrator, an approver of the folder of the copy or its publisher',
    example: true,
  })
  canUnpublish!: boolean;
}
