import { ApiPropertyOptional } from '@nestjs/swagger';

export class DefaultBudgetResponseDto {
  @ApiPropertyOptional({
    example: 'ORG/research',
    description:
      "The caller's default budget as DIAL Core reports it; absent when the default was cleared " +
      'or none is set.',
  })
  budget?: string;
}
