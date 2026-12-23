import {
  AttachmentType,
  messageAttachmentToDisplayAttachment,
  RequestStatus,
  type DisplayAttachment,
  type MessageAttachment,
} from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import {
  createAttachmentDisplayResolvers,
  isBlockedImageSource,
  isCanvasImageUrlAllowed,
  resolveGroupedVisualizerUrl,
} from '../attachment-display-resolvers';

const audio = (url: string): MessageAttachment => ({
  type: 'audio/mpeg',
  url,
  title: 'clip.mp3',
});

const attachmentDisplayResolvers = createAttachmentDisplayResolvers(
  () => false,
);

describe('attachmentDisplayResolvers', () => {
  describe('resolvePlayUrl', () => {
    it('plays a DIAL file through the files download endpoint', () => {
      expect(
        attachmentDisplayResolvers.resolvePlayUrl?.(
          audio('files/a1b2c3/clips/clip.mp3'),
        ),
      ).toBe('/api/v1/files/download?bucket=a1b2c3&path=clips%2Fclip.mp3');
    });

    it('plays a generated project file through the project artifact endpoint', () => {
      expect(
        attachmentDisplayResolvers.resolvePlayUrl?.(
          audio('projects/a1b2c3/Q4%20launch/files/artifacts/clip.mp3'),
        ),
      ).toBe(
        '/api/v1/projects/projects%2Fa1b2c3%2FQ4%20launch/artifacts/clip.mp3',
      );
    });
  });

  describe('resolvePreviewUrl', () => {
    const image = (url: string | undefined): MessageAttachment => ({
      type: 'image/png',
      url,
      title: 'pic.png',
    });
    const allowOrigin = (origin: string) => (url: URL) => url.origin === origin;
    const resolve = (
      url: string | undefined,
      isImageAllowed: (url: URL, c: { isSameOrigin: boolean }) => boolean,
    ) =>
      createAttachmentDisplayResolvers(isImageAllowed).resolvePreviewUrl(
        image(url),
      );

    it('refuses an external image when the origin is not allowed', () => {
      expect(resolve('https://evil.example/a.png', () => false)).toBeNull();
    });

    it('returns the normalized URL for an allowed external origin', () => {
      expect(
        resolve(
          'https://cdn.example/a.png',
          allowOrigin('https://cdn.example'),
        ),
      ).toBe('https://cdn.example/a.png');
    });

    it('refuses a protocol-relative URL resolving to an unlisted host', () => {
      expect(
        resolve('//evil.example/a.png', allowOrigin('https://cdn.example')),
      ).toBeNull();
    });

    it('refuses malformed, unsupported-scheme and missing URLs', () => {
      const allowAll = () => true;
      expect(resolve('http://[bad', allowAll)).toBeNull();
      expect(resolve('javascript:alert(1)', allowAll)).toBeNull();
      expect(resolve('data:image/png;base64,AAAA', allowAll)).toBeNull();
      expect(resolve(undefined, allowAll)).toBeNull();
    });

    it('keeps the root-relative BFF path for a DIAL file once the policy accepts it', () => {
      expect(resolve('files/a1b2c3/pic.png', () => true)).toBe(
        '/api/v1/files/download?bucket=a1b2c3&path=pic.png',
      );
    });

    it('refuses a DIAL file when the policy rejects its resolved path', () => {
      expect(resolve('files/a1b2c3/pic.png', () => false)).toBeNull();
    });

    it('keeps the encoded root-relative path of a nested project artifact', () => {
      expect(
        resolve(
          'projects/a1b2c3/Q4%20launch/files/artifacts/pic.png',
          () => true,
        ),
      ).toBe(
        '/api/v1/projects/projects%2Fa1b2c3%2FQ4%20launch/artifacts/pic.png',
      );
    });

    it('refuses an unsupported DIAL folder id', () => {
      expect(resolve('files/a1b2c3/folder/', () => true)).toBeNull();
      expect(resolve('files/a1b2c3', () => true)).toBeNull();
    });

    it('blocks an empty DIAL bucket without a raw or inline fallback', () => {
      const attachment = messageAttachmentToDisplayAttachment(
        { ...image('files//chart.png'), data: 'AAAA' },
        createAttachmentDisplayResolvers(() => true),
      );
      expect(attachment.isPreviewBlocked).toBe(true);
      expect(attachment.previewUrl).toBeUndefined();
      expect(
        resolveGroupedVisualizerUrl(attachment, () => true),
      ).toBeUndefined();
    });
  });
});

describe('isBlockedImageSource and isCanvasImageUrlAllowed', () => {
  const deny = () => false;
  const allow = () => true;

  it('blocks an external image source the policy refuses', () => {
    expect(
      isBlockedImageSource(
        { type: 'image/png', url: 'https://evil.example/a.png' },
        deny,
      ),
    ).toBe(true);
  });

  it.each([
    { type: 'image/png', reference_url: 'https://evil.example/id' },
    { reference_url: 'https://evil.example/chart%2EPNG?v=1' },
    {
      type: 'text/markdown',
      reference_type: 'image/png',
      reference_url: 'https://evil.example/id',
    },
  ])('checks inferred image references %o', (source) => {
    expect(isBlockedImageSource(source, deny)).toBe(true);
  });

  it('checks the reference URL as well as the url', () => {
    expect(
      isBlockedImageSource(
        {
          type: 'image/png',
          url: 'files/b/ok.png',
          reference_url: 'https://evil.example/a.png',
        },
        (url) => url.origin === window.location.origin,
      ),
    ).toBe(true);
  });

  it('never blocks a non-image or an allowed image', () => {
    expect(
      isBlockedImageSource(
        { type: 'application/pdf', url: 'https://x.example/a.pdf' },
        deny,
      ),
    ).toBe(false);
    expect(
      isBlockedImageSource(
        { type: 'image/png', url: 'https://cdn.example/a.png' },
        allow,
      ),
    ).toBe(false);
  });

  it('accepts local blob and data image URLs for the canvas and refuses refused remote ones', () => {
    expect(isCanvasImageUrlAllowed('blob:http://localhost/x', deny)).toBe(true);
    expect(isCanvasImageUrlAllowed('data:image/png;base64,AA', deny)).toBe(
      true,
    );
    expect(isCanvasImageUrlAllowed('https://evil.example/a.png', deny)).toBe(
      false,
    );
  });
});

describe('resolveGroupedVisualizerUrl', () => {
  const att = (overrides: Partial<DisplayAttachment>): DisplayAttachment => ({
    id: 'a',
    name: 'a.png',
    contentType: 'image/png',
    type: AttachmentType.Image,
    status: RequestStatus.Idle,
    url: 'files/b/a.png',
    ...overrides,
  });

  it('sends an absolute URL for an allowed DIAL image', () => {
    expect(resolveGroupedVisualizerUrl(att({}), () => true)).toBe(
      `${window.location.origin}/api/v1/files/download?bucket=b&path=a.png`,
    );
  });

  it('withholds an image carrying the blocked marker', () => {
    expect(
      resolveGroupedVisualizerUrl(att({ isPreviewBlocked: true }), () => true),
    ).toBeUndefined();
  });

  it('withholds a refused external image, also when shown as a link', () => {
    const external = att({
      url: 'https://evil.example/a.png',
      type: AttachmentType.Link,
    });
    expect(resolveGroupedVisualizerUrl(external, () => false)).toBeUndefined();
  });

  it('keeps an allowed external image and a non-image file untouched by the image policy', () => {
    expect(
      resolveGroupedVisualizerUrl(
        att({ url: 'https://cdn.example/a.png' }),
        () => true,
      ),
    ).toBe('https://cdn.example/a.png');
    expect(
      resolveGroupedVisualizerUrl(
        att({
          type: AttachmentType.File,
          contentType: 'application/pdf',
          url: 'files/b/a.pdf',
        }),
        () => false,
      ),
    ).toBe(
      `${window.location.origin}/api/v1/files/download?bucket=b&path=a.pdf`,
    );
  });
});
