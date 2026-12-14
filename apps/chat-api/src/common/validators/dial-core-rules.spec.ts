import { describe, expect, it } from 'vitest';
import {
  decodeSegment,
  hasControlChar,
  hasDotSegment,
  hasForbiddenNameChar,
  isDotSegment,
} from './dial-core-rules';

describe('dial-core-rules', () => {
  describe('hasControlChar', () => {
    it.each(['a\u0000b', 'a\tb', 'a\nb', 'a\u001fb'])('detects %j', (v) => {
      expect(hasControlChar(v)).toBe(true);
    });

    it.each(['', 'a b', 'a\u007fb', 'ünï'])('ignores %j', (v) => {
      expect(hasControlChar(v)).toBe(false);
    });
  });

  describe('hasForbiddenNameChar', () => {
    it.each(['a{b', 'a}b', 'a"b', 'a\\b', 'a\nb'])('flags %j', (v) => {
      expect(hasForbiddenNameChar(v)).toBe(true);
    });

    it.each(['AI & Data', 'a:b;c,d=e', "it's (ok)+*!$@", '100%', 'a/b'])(
      'allows %j',
      (v) => {
        expect(hasForbiddenNameChar(v)).toBe(false);
      },
    );
  });

  describe('isDotSegment', () => {
    it.each(['.', '..'])('is true for %j', (v) => {
      expect(isDotSegment(v)).toBe(true);
    });

    it.each(['', '...', 'a.', '.a', 'a..b'])('is false for %j', (v) => {
      expect(isDotSegment(v)).toBe(false);
    });
  });

  describe('decodeSegment', () => {
    it('decodes valid percent-encoding', () => {
      expect(decodeSegment('a%20b%2F')).toBe('a b/');
    });

    it('decodes ASCII escapes next to an invalid UTF-8 byte', () => {
      expect(decodeSegment('%FF%7B')).toBe('%FF{');
    });

    it('keeps a literal percent that is not an escape', () => {
      expect(decodeSegment('100%')).toBe('100%');
    });
  });

  describe('hasDotSegment', () => {
    it.each([
      '..',
      'a/./b',
      'a/%2e%2e/b',
      'a%2F..%2Fb',
      '%2E',
      'a/%FF%2e%2e%2F../b',
    ])('detects %j', (v) => {
      expect(hasDotSegment(v)).toBe(true);
    });

    it.each(['', 'a/b', 'Hi... there', 'v1..2', '%252e%252e', 'a%5cb'])(
      'ignores %j',
      (v) => {
        expect(hasDotSegment(v)).toBe(false);
      },
    );
  });
});
