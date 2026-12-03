import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, ValidateIf } from 'class-validator';
import {
  DISPLAY_NAME_PATTERN,
  DISPLAY_NAME_VALIDATION_MESSAGE,
} from '../../common/validators/display-name.pattern';

export class UpdateDefaultBudgetRequestDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'ORG/research',
    description:
      'The `<costObject>/<id>` of a budget the caller holds, to set it as the default; `null` ' +
      'clears the default. The property must be present: DIAL Core rejects a body without it.',
  })
  @ValidateIf((o: UpdateDefaultBudgetRequestDto) => o.budget !== null)
  @IsString()
  @Matches(DISPLAY_NAME_PATTERN, { message: DISPLAY_NAME_VALIDATION_MESSAGE })
  budget!: string | null;
}
