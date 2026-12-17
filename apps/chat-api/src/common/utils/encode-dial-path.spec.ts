import { describe, expect, it } from 'vitest';
import {
  encodeDialResourcePath,
  encodeDialResourcePathLikeCore,
  encodePlainDialResourcePath,
} from './encode-dial-path';

describe('encodeDialResourcePath', () => {
  it.each([
    ['returns an empty string for an empty path', { path: '', expected: '' }],
    [
      'encodes a single segment',
      { path: 'my file.txt', expected: 'my%20file.txt' },
    ],
    [
      'encodes each segment of a nested path independently',
      {
        path: 'folder one/my file.txt',
        expected: 'folder%20one/my%20file.txt',
      },
    ],
    [
      'does not double-encode already-encoded segments',
      { path: 'my%20file.txt', expected: 'my%20file.txt' },
    ],
    [
      'encodes unicode segments',
      {
        path: 'папка/файл.txt',
        expected: '%D0%BF%D0%B0%D0%BF%D0%BA%D0%B0/%D1%84%D0%B0%D0%B9%D0%BB.txt',
      },
    ],
    [
      'preserves a literal %2F inside a segment (does not treat it as a path separator)',
      { path: 'Team%2FApp One', expected: 'Team%2FApp%20One' },
    ],
  ])('%s', (_name, { path, expected }) => {
    expect(encodeDialResourcePath(path)).toBe(expected);
  });
});

describe('encodePlainDialResourcePath', () => {
  it.each([
    ['returns an empty string for an empty path', { path: '', expected: '' }],
    [
      'encodes each segment of a nested path independently',
      {
        path: 'folder one/my file.txt',
        expected: 'folder%20one/my%20file.txt',
      },
    ],
    [
      'encodes unicode segments',
      {
        path: 'папка/файл.txt',
        expected: '%D0%BF%D0%B0%D0%BF%D0%BA%D0%B0/%D1%84%D0%B0%D0%B9%D0%BB.txt',
      },
    ],
    [
      'does not treat a literal %2F inside a segment as a path separator',
      { path: 'Team%2FApp One', expected: 'Team%252FApp%20One' },
    ],
  ])('%s', (_name, { path, expected }) => {
    expect(encodePlainDialResourcePath(path)).toBe(expected);
  });

  /*
   * The whole reason this variant exists ([#8974](https://github.com/epam/ai-dial-chat/issues/8974)): `encodeDialResourcePath`
   * decodes first, so a folder literally named `test%20folder` collapses to
   * `test folder` and addresses a different resource.
   */
  it('escapes the percent sign of a literal percent escape in a plain name', () => {
    expect(encodePlainDialResourcePath('test%20folder')).toBe(
      'test%2520folder',
    );
    expect(encodeDialResourcePath('test%20folder')).toBe('test%20folder');
  });
});

describe('encodeDialResourcePathLikeCore', () => {
  /* The expectations of `UrlUtilTest` in ai-dial-core, which writes the urls a share request is compared with. */
  it.each([
    ['fo$l+=d,e#r 1', 'fo$l+=d,e%23r%201'],
    [
      'gpt-35-turbo__(`~!@#$^*-_+[]\'|<>.?")',
      "gpt-35-turbo__(%60~!@%23$%5E*-_+%5B%5D'%7C%3C%3E.%3F%22)",
    ],
    ['[Playback]', '%5BPlayback%5D'],
    ['folder 1', 'folder%201'],
  ])("writes %j as DIAL Core's own url does", (name, expected) => {
    expect(encodeDialResourcePathLikeCore(name)).toBe(expected);
  });

  it.each([
    ['dollar', 'a$b.pdf', 'a$b.pdf'],
    ['ampersand', 'Q&A.pdf', 'Q&A.pdf'],
    ['plus', 'Q4+Q1.pdf', 'Q4+Q1.pdf'],
    ['comma', 'Report, final.pdf', 'Report,%20final.pdf'],
    ['semicolon', 'a;b.pdf', 'a;b.pdf'],
    ['equals', 'a=b.pdf', 'a=b.pdf'],
    ['colon', 'a:b.pdf', 'a:b.pdf'],
    ['at sign', 'a@b.pdf', 'a@b.pdf'],
  ])('leaves the %s raw in a name', (_name, name, expected) => {
    expect(encodeDialResourcePathLikeCore(name)).toBe(expected);
  });

  it('is idempotent: a raw and an encoded spelling give one form', () => {
    expect(encodeDialResourcePathLikeCore('a,b')).toBe('a,b');
    expect(encodeDialResourcePathLikeCore('a%2Cb')).toBe('a,b');
    expect(encodeDialResourcePathLikeCore('Q%26A.pdf')).toBe('Q&A.pdf');
    expect(encodeDialResourcePathLikeCore('Q%26a%2520b')).toBe('Q&a%2520b');
    const once = encodeDialResourcePathLikeCore('files/b/Q&A, 2.pdf');
    expect(encodeDialResourcePathLikeCore(once)).toBe(once);
  });

  it('keeps an escaped percent sign escaped', () => {
    expect(encodeDialResourcePathLikeCore('Inline%2520Widget')).toBe(
      'Inline%2520Widget',
    );
  });

  it('encodes non-ASCII text, a space and each segment of a path', () => {
    expect(encodeDialResourcePathLikeCore('files/b/файл.txt')).toBe(
      'files/b/%D1%84%D0%B0%D0%B9%D0%BB.txt',
    );
    expect(
      encodeDialResourcePathLikeCore('files/my bucket/My folder/a b'),
    ).toBe('files/my%20bucket/My%20folder/a%20b');
  });

  it('keeps the trailing slash of a folder and leaves an empty path empty', () => {
    expect(encodeDialResourcePathLikeCore('files/b/Docs/')).toBe(
      'files/b/Docs/',
    );
    expect(encodeDialResourcePathLikeCore('')).toBe('');
  });

  it('differs from encodeDialResourcePath only in the characters Core leaves raw', () => {
    expect(encodeDialResourcePath('Q&A, 1:2.pdf')).toBe('Q%26A%2C%201%3A2.pdf');
    expect(encodeDialResourcePathLikeCore('Q&A, 1:2.pdf')).toBe(
      'Q&A,%201:2.pdf',
    );
  });
});
