import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';

/** One visible file at any depth under a project's `artifacts/` folder. */
export class ProjectArtifactItemDto {
  @ApiProperty({
    description: 'File basename for display, without its containing folders.',
    example: 'report.pdf',
  })
  @IsString()
  name!: string;

  @ApiPropertyOptional({
    description:
      'Full path relative to the project artifacts folder, used for downloads and identity; no segment starts with a dot. Always returned by this BFF; optional for older-server compatibility.',
    example: 'run-1/report.pdf',
  })
  @IsOptional()
  @IsString()
  path?: string;

  @ApiPropertyOptional({
    description: 'Last update time, in epoch milliseconds.',
    example: 1793606400000,
  })
  @IsOptional()
  @IsInt()
  updatedAt?: number;

  @ApiPropertyOptional({
    description: "Display name of the file's last writer, from DIAL Core.",
    example: 'Jane Doe',
  })
  @IsOptional()
  @IsString()
  author?: string;
}

/** Response of `GET /api/v1/projects/:id/artifacts`. */
export class ProjectArtifactListResponseDto {
  @ApiProperty({
    type: [ProjectArtifactItemDto],
    description:
      'Visible files at every depth under artifacts, newest first; dotfiles and files inside dot-folders are excluded.',
  })
  @ValidateNested({ each: true })
  items!: ProjectArtifactItemDto[];
}
