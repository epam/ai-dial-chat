import { ArgumentMetadata, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { UpdateDefaultBudgetRequestDto } from './update-default-budget-request.dto';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const METADATA: ArgumentMetadata = {
  type: 'body',
  metatype: UpdateDefaultBudgetRequestDto,
};

const accepts = async (body: unknown): Promise<boolean> =>
  pipe.transform(body, METADATA).then(
    () => true,
    () => false,
  );

describe('UpdateDefaultBudgetRequestDto', () => {
  it.each([
    ['a normal id', { budget: 'ORG/research' }],
    ['null', { budget: null }],
    ['a 256-character id', { budget: 'a'.repeat(256) }],
  ])('accepts %s', async (_name, body) => {
    expect(await accepts(body)).toBe(true);
  });

  it('keeps null as null', async () => {
    const result = await pipe.transform({ budget: null }, METADATA);
    expect(result.budget).toBeNull();
  });

  it.each([
    ['a missing budget', {}],
    ['a number', { budget: 5 }],
    ['an empty string', { budget: '' }],
    ['a 257-character id', { budget: 'a'.repeat(257) }],
    ['a control character', { budget: 'ORG/a\nb' }],
    ['an extra property', { budget: 'ORG/a', other: 1 }],
  ])('rejects %s', async (_name, body) => {
    expect(await accepts(body)).toBe(false);
  });
});
