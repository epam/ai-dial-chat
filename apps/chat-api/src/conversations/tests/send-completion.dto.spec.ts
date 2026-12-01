import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CompletionMode, SendCompletionDto } from '../dto/send-completion.dto';

describe('SendCompletionDto custom_content', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const validate = (customContent: Record<string, unknown>) =>
    pipe.transform(
      {
        generationId: 'cfeaf733-4ecd-4898-ad3b-d6835c0b5fc8',
        path: 'app__What datasets and publications are available to you? 1',
        model: 'app',
        mode: CompletionMode.Regenerate,
        message: 'What datasets and publications are available to you?',
        messageIndex: 1,
        custom_content: customContent,
      },
      { type: 'body', metatype: SendCompletionDto },
    );

  /* GitHub #10080: user messages stored by the earlier DIAL Chat carry it. */
  it('accepts the configuration_schema of a message stored by the earlier chat', async () => {
    const customContent = {
      configuration_value: { starter: 1 },
      configuration_schema: { type: 'object', properties: {} },
    };

    const result = (await validate(customContent)) as SendCompletionDto;

    expect(JSON.parse(JSON.stringify(result.custom_content))).toEqual(
      customContent,
    );
  });

  it('rejects a configuration_schema that is not an object', async () => {
    await expect(
      validate({ configuration_schema: 'schema' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('still rejects an unknown custom_content field', async () => {
    await expect(validate({ unknown_field: 1 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
