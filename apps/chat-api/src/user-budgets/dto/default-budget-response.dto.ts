import { ApiPropertyOptional } from '@nestjs/swagger';

export class DefaultBudgetResponseDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'ORG/research',
    description:
      "The caller's default budget as DIAL Core reports it; DIAL Core sends `null` when the default was " +
      'cleared or none is set.',
  })
  budget?: string | null;
}
