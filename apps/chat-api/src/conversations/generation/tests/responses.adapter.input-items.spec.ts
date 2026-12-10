import { describe, expect, it } from 'vitest';
import { ConversationMessageRole } from '../../dto/conversation-message.dto';
import { makeAdapter } from './responses-adapter.fixtures';

describe('ResponsesAdapter', () => {
  describe('buildInputItem — exercised via buildRequest', () => {
    it('does not replay message-level custom_fields into the upstream input', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.Assistant,
            content: 'Answer',
            custom_fields: {
              annotations: [{ index: 0 }],
              configuration: { deep_research: false },
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input[0]).toEqual({
        role: 'assistant',
        content: 'Answer',
      });
      expect(request).not.toHaveProperty('custom_fields');
    });

    it('replays an assistant message with attachments as plain text, never input_text parts', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.Assistant,
            content: 'Rates found',
            custom_content: {
              attachments: [{ type: 'image/png', url: 'files/bucket/img.png' }],
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input[0]).toEqual({
        role: 'assistant',
        content: 'Rates found',
      });
    });

    it('maps a URL-referenced image attachment to an input_image content part', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.User,
            content: 'Look at this',
            custom_content: {
              attachments: [{ type: 'image/png', url: 'files/bucket/img.png' }],
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input[0]).toEqual({
        role: 'user',
        content: [
          { type: 'input_text', text: 'Look at this' },
          { type: 'input_image', image_url: 'files/bucket/img.png' },
        ],
      });
    });

    it('maps an inline base64 image to an input_image data-URI', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.User,
            content: 'Here',
            custom_content: {
              attachments: [{ type: 'image/jpeg', data: 'abc123' }],
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input[0]).toEqual({
        role: 'user',
        content: [
          { type: 'input_text', text: 'Here' },
          { type: 'input_image', image_url: 'data:image/jpeg;base64,abc123' },
        ],
      });
    });

    it('strips MIME parameters from the type before building a base64 data-URI to keep the URI well-formed', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.User,
            content: 'Here',
            custom_content: {
              attachments: [
                { type: 'image/png; charset=utf-8', data: 'abc123' },
              ],
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input[0]).toEqual({
        role: 'user',
        content: [
          { type: 'input_text', text: 'Here' },
          { type: 'input_image', image_url: 'data:image/png;base64,abc123' },
        ],
      });
    });

    it('drops non-image attachments and wraps the message text in an input_text part', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.User,
            content: 'See attached',
            custom_content: {
              attachments: [
                {
                  type: 'application/pdf',
                  url: 'https://example.com/doc.pdf',
                },
              ],
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      /*
       * A non-image attachment has a url so it survives the data||url filter
       * (validAttachments is non-empty), but it is excluded from imageParts.
       * The code therefore takes the array-content path and wraps the message
       * text into an input_text part rather than returning a plain string.
       */
      expect(request.input[0]).toEqual({
        role: 'user',
        content: [{ type: 'input_text', text: 'See attached' }],
      });
    });

    it('drops attachments that have neither data nor url', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.User,
            content: 'Here',
            custom_content: {
              attachments: [{ type: 'image/png' }],
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input[0]).toEqual({
        role: 'user',
        content: 'Here',
      });
    });

    it('omits the input_text part when the message has no text content but has image attachments', () => {
      const { adapter } = makeAdapter();
      const request = adapter.buildRequest({
        model: 'gpt-4o',
        startConversation: { prompt: '' } as never,
        messagesForCompletion: [
          {
            role: ConversationMessageRole.User,
            content: '',
            custom_content: {
              attachments: [
                {
                  type: 'image/png',
                  url: 'https://example.com/img.png',
                },
              ],
            },
          } as never,
        ],
        temperatureSupported: false,
      });

      expect(request.input[0]).toEqual({
        role: 'user',
        content: [
          { type: 'input_image', image_url: 'https://example.com/img.png' },
        ],
      });
    });
  });
});
