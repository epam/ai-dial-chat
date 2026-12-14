import { describe, expect, it, vi } from 'vitest';
import { MarkdownImageUrlVerdict } from '../../types/markdown-image';
import { classifyMarkdownImageUrl } from '../markdown-image-url';

const denyAll = () => false;

describe('classifyMarkdownImageUrl', () => {
  it.each([
    ['a relative path', 'files/bucket/a.png'],
    ['a root-relative BFF path', '/api/v1/files/download?bucket=b&path=a.png'],
    ['an absolute same-origin URL', `${window.location.origin}/a.png`],
  ])('asks the host about %s as same-origin', (_name, url) => {
    const isImageAllowed = vi.fn(() => true);

    expect(classifyMarkdownImageUrl(url, isImageAllowed)).toBe(
      MarkdownImageUrlVerdict.Allowed,
    );
    expect(isImageAllowed).toHaveBeenCalledWith(
      new URL(url, window.location.href),
      { isSameOrigin: true },
    );
  });

  it('blocks a same-origin URL the host rejects', () => {
    expect(
      classifyMarkdownImageUrl(
        '/api/v1/deployment-route/app/x?d=secret',
        denyAll,
      ),
    ).toBe(MarkdownImageUrlVerdict.Blocked);
  });

  it.each([
    ['an https URL', 'https://other.example/a.png'],
    ['an http URL', 'http://other.example/a.png'],
    ['a protocol-relative URL', '//other.example/a.png'],
    ['a backslash-prefixed URL', '/\\other.example/a.png'],
  ])('asks the host about %s as cross-origin', (_name, url) => {
    const isImageAllowed = vi.fn(denyAll);

    expect(classifyMarkdownImageUrl(url, isImageAllowed)).toBe(
      MarkdownImageUrlVerdict.Blocked,
    );
    expect(isImageAllowed).toHaveBeenCalledWith(expect.any(URL), {
      isSameOrigin: false,
    });
  });

  it('passes the parsed cross-origin URL to the host', () => {
    const isImageAllowed = vi.fn(() => true);

    expect(
      classifyMarkdownImageUrl('//img.example.com/a.png', isImageAllowed),
    ).toBe(MarkdownImageUrlVerdict.Allowed);
    expect(isImageAllowed).toHaveBeenCalledWith(
      new URL(`${window.location.protocol}//img.example.com/a.png`),
      { isSameOrigin: false },
    );
  });

  it.each([
    ['an empty string', ''],
    ['a data URL', 'data:image/png;base64,AAAA'],
    ['a blob URL', 'blob:https://other.example/1'],
    ['a mailto URL', 'mailto:a@example.com'],
    ['an unparsable URL', 'http://[::1'],
  ])(
    'marks %s unfetchable even when the host allows everything',
    (_name, url) => {
      const isImageAllowed = vi.fn(() => true);

      expect(classifyMarkdownImageUrl(url, isImageAllowed)).toBe(
        MarkdownImageUrlVerdict.Unfetchable,
      );
      expect(isImageAllowed).not.toHaveBeenCalled();
    },
  );
});
