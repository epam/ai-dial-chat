import { describe, expect, it } from 'vitest';
import {
  isFirstPartyImagePath,
  isMarkdownImageAllowed,
} from '../markdown-image-policy';

const sameOrigin = { isSameOrigin: true };
const crossOrigin = { isSameOrigin: false };
const toUrl = (path: string) => new URL(path, window.location.href);

describe('isFirstPartyImagePath', () => {
  it.each([
    ['the DIAL file download route', '/api/v1/files/download'],
    ['a project context file', '/api/v1/projects/p%2F1/files/a.png'],
    ['a project output', '/api/v1/projects/p/artifacts/run%2Fchart.png'],
    ['a theme asset', '/api/v1/themes/assets/logo'],
    ['a theme icon', '/api/themes/icon'],
    ['a built asset', '/assets/app-shell-B0D9GW64.css'],
    ['a root-level static file', '/favicon.ico'],
  ])('allows %s', (_name, pathname) => {
    expect(isFirstPartyImagePath(pathname)).toBe(true);
  });

  it.each([
    ['a deployment route', '/api/v1/deployment-route/my-app/x'],
    ['an MCP app resource', '/api/v1/toolsets/t/mcp-app-resource'],
    ['another API route', '/api/v1/conversations'],
    ['a case variant of the download route', '/API/v1/files/download'],
    ['a sub-path of the download route', '/api/v1/files/download/x'],
    ['a nested project context file', '/api/v1/projects/p/files/a/b.png'],
    ['another project folder', '/api/v1/projects/p/secrets/a.png'],
    ['a nested theme asset', '/api/v1/themes/assets/a/b'],
    ['an SPA route', '/conversations/abc'],
    ['the site root', '/'],
  ])('refuses %s', (_name, pathname) => {
    expect(isFirstPartyImagePath(pathname)).toBe(false);
  });
});

describe('isMarkdownImageAllowed', () => {
  it('judges a same-origin URL by its path and ignores the origin list', () => {
    expect(
      isMarkdownImageAllowed(
        toUrl('/api/v1/files/download?bucket=b&path=a.png'),
        sameOrigin,
        [],
      ),
    ).toBe(true);
    expect(
      isMarkdownImageAllowed(
        toUrl('/api/v1/deployment-route/app/x?d=secret'),
        sameOrigin,
        [window.location.origin],
      ),
    ).toBe(false);
  });

  it('refuses a dot-segment path that normalises onto a passthrough route', () => {
    expect(
      isMarkdownImageAllowed(
        toUrl('/api/v1/files/download/../../deployment-route/app/x'),
        sameOrigin,
        [],
      ),
    ).toBe(false);
  });

  it('judges a cross-origin URL by the origin list only', () => {
    const url = new URL('https://img.example.com/api/v1/files/download');

    expect(isMarkdownImageAllowed(url, crossOrigin, [])).toBe(false);
    expect(
      isMarkdownImageAllowed(url, crossOrigin, ['https://img.example.com']),
    ).toBe(true);
  });
});
