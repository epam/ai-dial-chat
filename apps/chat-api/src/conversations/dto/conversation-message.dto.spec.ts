import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import {
  ConversationMessageDto,
  ConversationMessageRole,
} from './conversation-message.dto';

const makeMessage = (overrides: Record<string, unknown> = {}) =>
  plainToInstance(ConversationMessageDto, {
    role: ConversationMessageRole.Assistant,
    content: 'answer',
    timestamp: '2026-01-01T00:00:00.000Z',
    ...overrides,
  });

const errorsFor = async (dto: ConversationMessageDto): Promise<string[]> =>
  (await validate(dto)).map((error) => error.property);

/* Mirrors the global pipe options set in `main.ts`. */
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

describe('ConversationMessageDto — custom_fields', () => {
  it('accepts a custom_fields object with configuration and annotations', async () => {
    const message = makeMessage({
      custom_fields: {
        configuration: { deep_research: true },
        annotations: [{ index: 0 }],
      },
    });
    expect(await errorsFor(message)).toEqual([]);
  });

  it('accepts an omitted custom_fields', async () => {
    expect(await errorsFor(makeMessage())).toEqual([]);
  });

  it('rejects a non-object custom_fields through the validation pipe', async () => {
    await expect(
      pipe.transform(
        {
          role: 'assistant',
          content: 'answer',
          timestamp: '2026-01-01T00:00:00.000Z',
          custom_fields: 'not-an-object',
        },
        { type: 'body', metatype: ConversationMessageDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a custom_fields nested deeper than maxDepth 10', async () => {
    /* Build an 11-level-deep object: depth 11 exceeds maxDepth 10. */
    let deep: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 10; i++) deep = { nested: deep };
    const message = makeMessage({ custom_fields: deep });
    expect(await errorsFor(message)).toContain('custom_fields');
  });

  it('rejects a custom_fields with more than maxKeys 500 top-level keys', async () => {
    const configuration: Record<string, unknown> = {};
    for (let i = 0; i < 501; i++) configuration[`key_${i}`] = i;
    const message = makeMessage({ custom_fields: { configuration } });
    expect(await errorsFor(message)).toContain('custom_fields');
  });
});
