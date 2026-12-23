import { describe, expect, it, vi } from 'vitest';
import type { MessageAttachment } from '../../models/chat';
import { AttachmentType } from '../../types/attachment';
import {
  messageAttachmentToDisplayAttachment,
  messageAttachmentsToDisplayAttachments,
} from '../message-attachment-to-display';

describe('messageAttachmentToDisplayAttachment', () => {
  it('maps an image attachment with a remote url using default resolvers', () => {
    const dto: MessageAttachment = {
      type: 'image/png',
      title: 'chart.png',
      url: 'files/user-bucket/chart.png',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment).toMatchObject({
      id: 'files/user-bucket/chart.png',
      name: 'chart.png',
      contentType: 'image/png',
      type: AttachmentType.Image,
      url: 'files/user-bucket/chart.png',
      previewUrl: 'files/user-bucket/chart.png',
    });
  });

  it('uses a custom resolvePreviewUrl callback when provided', () => {
    const dto: MessageAttachment = {
      type: 'image/jpeg',
      title: 'photo.jpg',
      url: 'files/user-bucket/photo.jpg',
    };
    const resolvePreviewUrl = vi.fn(
      () => '/api/v1/files/download?path=user-bucket/photo.jpg',
    );

    const attachment = messageAttachmentToDisplayAttachment(dto, {
      resolvePreviewUrl,
    });

    expect(resolvePreviewUrl).toHaveBeenCalledWith(dto);
    expect(attachment.previewUrl).toBe(
      '/api/v1/files/download?path=user-bucket/photo.jpg',
    );
  });

  it('maps an audio attachment with a remote url using default resolvers (fixed gap)', () => {
    const dto: MessageAttachment = {
      type: 'audio/mpeg',
      title: 'recording.mp3',
      url: 'files/user-bucket/recording.mp3',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.type).toBe(AttachmentType.Audio);
    expect(attachment.playUrl).toBe('files/user-bucket/recording.mp3');
  });

  it('uses a custom resolvePlayUrl callback when provided', () => {
    const dto: MessageAttachment = {
      type: 'audio/wav',
      title: 'voice.wav',
      url: 'files/user-bucket/voice.wav',
    };
    const resolvePlayUrl = vi.fn(
      () => '/api/v1/files/download?path=user-bucket/voice.wav',
    );

    const attachment = messageAttachmentToDisplayAttachment(dto, {
      resolvePlayUrl,
    });

    expect(resolvePlayUrl).toHaveBeenCalledWith(dto);
    expect(attachment.playUrl).toBe(
      '/api/v1/files/download?path=user-bucket/voice.wav',
    );
  });

  it('synthesizes a data: URL for an inline-data audio attachment without a url', () => {
    const dto: MessageAttachment = {
      type: 'audio/mpeg',
      title: 'clip.mp3',
      data: 'SGVsbG8=',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.playUrl).toBe('data:audio/mpeg;base64,SGVsbG8=');
  });

  it('synthesizes a data: URL for an inline-data image attachment without a url', () => {
    const dto: MessageAttachment = {
      type: 'image/png',
      title: 'image.png',
      data: 'iVBORw0KGgo=',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.previewUrl).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('does not synthesize a data: URL when inline data MIME type is not media', () => {
    const dto: MessageAttachment = {
      type: 'text/html',
      title: 'image.png',
      data: 'PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.type).toBe(AttachmentType.File);
    expect(attachment.previewUrl).toBeUndefined();
    expect(attachment.playUrl).toBeUndefined();
    expect(attachment.data).toBe('PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==');
  });

  it('preserves inline data for non-image, non-audio attachments', () => {
    const dto: MessageAttachment = {
      type: 'text/markdown',
      title: '[1] RAG search result',
      data: 'The **main idea** is to support life sciences research.',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.type).toBe(AttachmentType.File);
    expect(attachment.data).toBe(
      'The **main idea** is to support life sciences research.',
    );
    expect(attachment.previewUrl).toBeUndefined();
    expect(attachment.url).toBeUndefined();
  });

  it('treats attachments without a MIME type as files', () => {
    const dto: MessageAttachment = {
      title: 'report',
      url: 'files/report',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment).toMatchObject({
      id: 'files/report',
      name: 'report',
      contentType: '',
      type: AttachmentType.File,
    });
    expect(attachment.previewUrl).toBeUndefined();
    expect(attachment.playUrl).toBeUndefined();
  });

  it('falls back the id to data when url is absent', () => {
    const dto: MessageAttachment = {
      type: 'application/pdf',
      title: 'report.pdf',
      data: 'SGVsbG8=',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.id).toBe('SGVsbG8=');
  });

  it('falls back the id to title when neither url nor data is present', () => {
    const dto: MessageAttachment = {
      type: 'application/pdf',
      title: 'report.pdf',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.id).toBe('report.pdf');
  });

  it('includes referenceUrl when present on the dto', () => {
    const dto: MessageAttachment = {
      type: 'application/pdf',
      title: 'report.pdf',
      reference_url: 'https://example.com/report.pdf',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.referenceUrl).toBe('https://example.com/report.pdf');
  });

  it('infers contentType as PDF from a reference_url page anchor when the chunk type is generic', () => {
    const dto: MessageAttachment = {
      type: 'text/markdown',
      title: '[0.2818] uploads/report.pdf',
      data: 'ejKc :',
      reference_url: 'files/bucket/uploads/report.pdf#page=81',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.contentType).toBe('application/pdf');
  });

  it('prefers reference_type over the inferred extension for reference-only attachments', () => {
    const dto: MessageAttachment = {
      type: 'text/markdown',
      title: 'livescience.com',
      data: 'Dinosaurs first appeared in the Triassic',
      reference_url: 'https://example.com/redirect/report.pdf',
      reference_type: 'text/html',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.contentType).toBe('text/html');
  });

  it('keeps the original type when a url is present even if reference_url looks like a PDF', () => {
    const dto: MessageAttachment = {
      type: 'text/markdown',
      title: 'report.pdf',
      url: 'files/bucket/report.md',
      reference_url: 'files/bucket/report.pdf#page=1',
    };

    const attachment = messageAttachmentToDisplayAttachment(dto);

    expect(attachment.contentType).toBe('text/markdown');
    expect(attachment.referenceContentType).toBe('application/pdf');
  });

  it('keeps an explicit reference MIME type separate from the primary image', () => {
    const attachment = messageAttachmentToDisplayAttachment({
      title: 'chart.png',
      type: 'image/png',
      url: 'files/demo/chart.png',
      reference_url: 'https://sources.example/report',
      reference_type: 'text/html',
    });

    expect(attachment.contentType).toBe('image/png');
    expect(attachment.referenceContentType).toBe('text/html');
  });

  describe('refused image previews', () => {
    const dto: MessageAttachment = {
      type: 'image/png',
      title: 'leak.png',
      url: 'https://evil.example/leak.png',
      data: 'AAAA',
      reference_url: 'https://evil.example/ref.png',
    };

    it('marks the image blocked and offers no source when the resolver returns null', () => {
      const attachment = messageAttachmentToDisplayAttachment(dto, {
        resolvePreviewUrl: () => null,
      });

      expect(attachment.isPreviewBlocked).toBe(true);
      expect(attachment.previewUrl).toBeUndefined();
      expect(attachment.id).toBe(dto.url);
      expect(attachment.url).toBe(dto.url);
    });

    it('keeps the legacy raw fallback when the resolver returns undefined', () => {
      const attachment = messageAttachmentToDisplayAttachment(dto, {
        resolvePreviewUrl: () => undefined,
      });

      expect(attachment.isPreviewBlocked).toBeUndefined();
      expect(attachment.previewUrl).toBe(dto.url);
    });

    it('refuses an image presented as a link (url plus reference_url) and keeps the link type', () => {
      const attachment = messageAttachmentToDisplayAttachment(
        {
          type: 'image/png',
          title: 'l.png',
          url: 'https://evil.example/l.png',
          reference_url: 'https://evil.example/page',
        },
        { resolvePreviewUrl: () => null },
      );

      expect(attachment.type).toBe(AttachmentType.Link);
      expect(attachment.previewUrl).toBeUndefined();
    });

    it.each([
      { type: 'image/png', reference_url: 'https://evil.example/id' },
      {
        type: 'text/markdown',
        reference_url: 'https://evil.example/r.png?q=1',
      },
      {
        reference_type: 'Image/WebP',
        reference_url: 'https://evil.example/id',
      },
      {
        type: 'image/png',
        url: 'https://cdn.example/ok.png',
        reference_url: 'https://evil.example/r.png',
      },
    ])('honors refusal of an image reference %o', (fields) => {
      const attachment = messageAttachmentToDisplayAttachment(
        {
          title: 'r.png',
          ...fields,
        },
        {
          resolvePreviewUrl: ({ url }) =>
            url === fields.reference_url ? null : url,
        },
      );

      expect(attachment.previewUrl).toBeUndefined();
      expect(attachment.isPreviewBlocked).toBe(true);
    });

    it('does not mutate the input DTO when mapping a list with a refusal', () => {
      const copy = structuredClone(dto);

      const [attachment] = messageAttachmentsToDisplayAttachments([dto], {
        resolvePreviewUrl: () => null,
      });

      expect(attachment.isPreviewBlocked).toBe(true);
      expect(dto).toEqual(copy);
    });
  });
});
