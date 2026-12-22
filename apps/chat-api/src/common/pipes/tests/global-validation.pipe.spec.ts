import { BadRequestException, Logger } from '@nestjs/common';
import { Type } from 'class-transformer';
import type { ValidationError } from 'class-validator';
import { IsString, ValidateNested } from 'class-validator';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGlobalValidationPipe,
  flattenValidationErrors,
} from '../global-validation.pipe';

const nestedErrors: ValidationError[] = [
  {
    property: 'name',
    value: undefined,
    constraints: { isString: 'name must be a string' },
    children: [],
  },
  {
    property: 'child',
    value: { name: 42, apiKey: 'secret-key' },
    children: [
      {
        property: 'name',
        value: 42,
        constraints: { isString: 'name must be a string' },
        children: [],
      },
    ],
  },
];

describe('flattenValidationErrors', () => {
  it('flattens nested children with dotted property paths', () => {
    expect(flattenValidationErrors(nestedErrors)).toEqual([
      { property: 'name', constraints: { isString: 'name must be a string' } },
      {
        property: 'child.name',
        constraints: { isString: 'name must be a string' },
      },
    ]);
  });

  it('never includes the submitted value', () => {
    const flattened = flattenValidationErrors(nestedErrors);

    expect(JSON.stringify(flattened)).not.toContain('secret-key');
    flattened.forEach((entry) => expect(entry).not.toHaveProperty('value'));
  });
});

class ChildDto {
  @IsString()
  name!: string;
}

class ParentDto {
  @IsString()
  name!: string;

  @ValidateNested()
  @Type(() => ChildDto)
  child!: ChildDto;
}

const transformBody = (body: unknown): Promise<unknown> =>
  createGlobalValidationPipe().transform(body, {
    type: 'body',
    metatype: ParentDto,
  });

describe('createGlobalValidationPipe', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects with the flat, unprefixed message list', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const error = await transformBody({ child: { name: 42 } }).catch(
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      statusCode: 400,
      message: ['name must be a string', 'name must be a string'],
      error: 'Bad Request',
    });
  });

  it('logs the flattened errors without the submitted value', async () => {
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    await transformBody({
      name: 'ok',
      child: { name: 'secret-key-42', extra: 1 },
    }).catch(() => undefined);

    expect(warnSpy).toHaveBeenCalledOnce();
    const [message] = warnSpy.mock.calls[0] as [string];
    expect(message).toContain('child.extra');
    expect(message).not.toContain('secret-key-42');
  });
});
