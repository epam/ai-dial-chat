import { describe, expect, it, vi } from 'vitest';
import { MarkdownImageUrlVerdict } from '../../types/markdown-image';
import { classifyMarkdownImageUrl } from '../markdown-image-url';

const denyAll = () => false;

describe('classifyMarkdownImageUrl', () => {
  it.each([
    ['a relative path', 'files/bucket/a.png'],
    ['a root-relative BFF path', '/api/v1/files/download?bucket=b&path=a.png'],
    ['an absolute same-origin URL', `${window.location.origin}/a.png`],
  ])('allows %s without asking the host', (_name, url) => {
    const isExternalImageAllowed = vi.fn(denyAll);

    expect(classifyMarkdownImageUrl(url, isExternalImageAllowed)).toBe(
      MarkdownImageUrlVerdict.Allowed,
    );
    expect(isExternalImageAllowed).not.toHaveBeenCalled();
  });

  it.each([
    ['an https URL', 'https://other.example/a.png'],
    ['an http URL', 'http://other.example/a.png'],
    ['a protocol-relative URL', '//other.example/a.png'],
    ['a backslash-prefixed URL', '/\\other.example/a.png'],
  ])('blocks %s by default', (_name, url) => {
    expect(classifyMarkdownImageUrl(url, denyAll)).toBe(
      MarkdownImageUrlVerdict.Blocked,
    );
  });

  it('passes the parsed cross-origin URL to the host', () => {
    const isExternalImageAllowed = vi.fn(() => true);

    expect(
      classifyMarkdownImageUrl(
        '//img.example.com/a.png',
        isExternalImageAllowed,
      ),
    ).toBe(MarkdownImageUrlVerdict.Allowed);
    expect(isExternalImageAllowed).toHaveBeenCalledWith(
      new URL(`${window.location.protocol}//img.example.com/a.png`),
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
      const isExternalImageAllowed = vi.fn(() => true);

      expect(classifyMarkdownImageUrl(url, isExternalImageAllowed)).toBe(
        MarkdownImageUrlVerdict.Unfetchable,
      );
      expect(isExternalImageAllowed).not.toHaveBeenCalled();
    },
  );
});
