import { applyDecorators } from '@nestjs/common';
import { ApiHeader, ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { IsPlainDialResourceId } from '../../common/validators/dial-resource-id.validator';

/** Lowercased header name used to read the conditional `If-Match` request header off `Request`. */
export const IF_MATCH_HEADER = 'if-match';

/**
 * Shared `filePath` field decorator for the DTOs that address one existing
 * file inside a skill (the file download query). The value names a resource
 * DIAL Core already holds, so it is validated like any resource id
 * (`IsPlainDialResourceId`) rather than by the rule for names this application
 * writes.
 */
export const SkillFilePathField = () =>
  applyDecorators(
    IsString(),
    IsNotEmpty(),
    /*
     * IsPlainDialResourceId()'s own declared return type
     * (`(object: object, propertyName: string) => void`) is narrower than
     * `PropertyDecorator` (`propertyKey: string | symbol`) — fine for direct
     * `@IsPlainDialResourceId()` field application, but `applyDecorators`
     * requires the formal `PropertyDecorator` shape.
     */
    IsPlainDialResourceId() as PropertyDecorator,
    MaxLength(1024),
    ApiProperty({
      description: 'Relative path of the file within the skill',
      example: 'scripts/helper.py',
    }),
  );

/**
 * Shared `@ApiHeader` decorator documenting the conditional `If-Match`
 * request header for skill mutation endpoints. The verified SDK schema
 * declares this header per-operation, not per-DTO (see `openspec/changes/archive/2026-08-10-add-skills-bff-api/design.md` D2), so
 * it's applied to controller methods rather than modeled as a validated DTO
 * field. `updateSkill` passes `{ required: true }` — DIAL Core itself
 * doesn't require it (it would just be an unconditional overwrite), but this
 * BFF does, as a deliberate safety rail (`openspec/changes/archive/2026-08-13-fix-skill-editor-core-contract/design.md`'s `428` decision).
 */
export const ApiIfMatchHeader = (
  options: { required?: boolean } = {},
): MethodDecorator =>
  ApiHeader({
    name: 'If-Match',
    required: options.required ?? false,
    description:
      'ETag of the resource version to operate on, for optimistic concurrency control',
  });
