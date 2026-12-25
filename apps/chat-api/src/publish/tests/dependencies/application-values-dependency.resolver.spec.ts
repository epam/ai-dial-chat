import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationValuesDependencyResolver } from '../../dependencies/application-values-dependency.resolver';
import { ResourceDependencyType } from '../../dto/resource-dependency.dto';

const CONTEXT = { accessToken: 'token-1', userSub: 'user-1' };

describe('ApplicationValuesDependencyResolver', () => {
  let getApplicationSchema: ReturnType<typeof vi.fn>;
  let resolver: ApplicationValuesDependencyResolver;

  beforeEach(() => {
    getApplicationSchema = vi.fn().mockResolvedValue({
      $defs: {
        Skill: {
          properties: {
            type: { const: 'dial-prompt' },
            url: { 'dial:resource': true },
          },
        },
      },
      properties: {
        skills: { items: { oneOf: [{ $ref: '#/$defs/Skill' }] } },
      },
    });
    resolver = new ApplicationValuesDependencyResolver({
      getApplicationSchema,
    } as never);
  });

  it('lists private references of unsaved values', async () => {
    const result = await resolver.resolveFromValues(
      CONTEXT,
      'https://schema/form',
      {
        skills: [
          { type: 'dial-prompt', url: 'prompts/bucket-1/Support/Hi' },
          { type: 'dial-prompt', url: 'prompts/public/Org/Shared' },
        ],
      },
    );

    expect(result).toEqual([
      {
        id: 'prompts/bucket-1/Support/Hi',
        name: 'Hi',
        type: ResourceDependencyType.Prompt,
        location: 'Support',
      },
    ]);
    expect(getApplicationSchema).toHaveBeenCalledWith(
      'user-1',
      'token-1',
      'https://schema/form',
    );
  });

  describe('knowledge-base files marked with the deprecated dial:file', () => {
    const FILE_SCHEMA = {
      properties: {
        contexts: {
          items: {
            properties: { url: { 'dial:file': true, type: 'string' } },
          },
        },
      },
    };
    const values = {
      contexts: [
        { type: 'file', url: 'files/bucket-1/uploads/docs/a%20b.pdf' },
        { type: 'folder', url: 'files/bucket-1/uploads/docs/' },
        { type: 'file', url: 'files/public/shared.pdf' },
      ],
    };

    it('are left out by default, as publishing needs', async () => {
      getApplicationSchema.mockResolvedValue(FILE_SCHEMA);

      expect(
        await resolver.resolveFromValues(CONTEXT, 'https://schema/q', values),
      ).toEqual([]);
    });

    it('are listed as files and folders when sharing asks for them, public ones excluded', async () => {
      getApplicationSchema.mockResolvedValue(FILE_SCHEMA);

      const result = await resolver.resolveFromValues(
        CONTEXT,
        'https://schema/q',
        values,
        { includeDialFile: true },
      );

      expect(result).toEqual([
        {
          id: 'files/bucket-1/uploads/docs/a%20b.pdf',
          name: 'a b.pdf',
          type: ResourceDependencyType.File,
          location: 'uploads/docs',
        },
        {
          id: 'files/bucket-1/uploads/docs/',
          name: 'docs',
          type: ResourceDependencyType.File,
          location: 'uploads',
        },
      ]);
    });
  });

  it('throws when the schema cannot be fetched', async () => {
    getApplicationSchema.mockRejectedValue(new Error('schema failed'));

    await expect(
      resolver.resolveFromValues(CONTEXT, 'https://schema/form', { a: 1 }),
    ).rejects.toThrow('schema failed');
  });
});
