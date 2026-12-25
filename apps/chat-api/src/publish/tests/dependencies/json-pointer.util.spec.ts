import { describe, expect, it } from 'vitest';
import {
  JsonPointerError,
  getJsonPointer,
  parseJsonPointer,
  setJsonPointer,
} from '../../dependencies/json-pointer.util';

describe('parseJsonPointer', () => {
  it('splits a pointer into tokens', () => {
    expect(parseJsonPointer('/a/0/b')).toEqual(['a', '0', 'b']);
  });

  it('unescapes ~1 to a slash and ~0 to a tilde, in that order', () => {
    expect(parseJsonPointer('/a~1b/c~0d/~01')).toEqual(['a/b', 'c~d', '~1']);
  });

  it('keeps an empty token', () => {
    expect(parseJsonPointer('/a//b')).toEqual(['a', '', 'b']);
  });

  it('rejects a pointer that does not start with a slash', () => {
    expect(() => parseJsonPointer('a/b')).toThrow(JsonPointerError);
  });
});

describe('getJsonPointer', () => {
  const doc = { a: [{ 'b/c': 'x' }], 'm~n': 1 };

  it('reads through objects and arrays', () => {
    expect(getJsonPointer(doc, '/a/0/b~1c')).toBe('x');
    expect(getJsonPointer(doc, '/m~0n')).toBe(1);
  });

  it.each([
    '/missing',
    '/a/1',
    '/a/-',
    '/a/01',
    '/a/x',
    '/a/0/b~1c/deeper',
    '/__proto__',
    '/a/0/constructor',
  ])('throws for %s', (pointer) => {
    expect(() => getJsonPointer(doc, pointer)).toThrow(JsonPointerError);
  });
});

describe('setJsonPointer', () => {
  it('replaces a value at an object key and returns a copy', () => {
    const doc = { a: { b: 'old' }, c: 1 };

    const result = setJsonPointer(doc, '/a/b', 'new');

    expect(result).toEqual({ a: { b: 'new' }, c: 1 });
    expect(doc).toEqual({ a: { b: 'old' }, c: 1 });
  });

  it('replaces a value at an array index', () => {
    const doc = { list: ['x', 'y', 'z'] };

    expect(setJsonPointer(doc, '/list/1', 'Y')).toEqual({
      list: ['x', 'Y', 'z'],
    });
    expect(doc.list).toEqual(['x', 'y', 'z']);
  });

  it('writes through escaped tokens', () => {
    expect(setJsonPointer({ 'a/b': { 'c~d': 1 } }, '/a~1b/c~0d', 2)).toEqual({
      'a/b': { 'c~d': 2 },
    });
  });

  it('shares the branches it does not touch', () => {
    const untouched = { keep: true };
    const result = setJsonPointer({ a: 'x', other: untouched }, '/a', 'y') as {
      other: unknown;
    };

    expect(result.other).toBe(untouched);
  });

  it.each(['/missing', '/list/3', '/list/-', '/list/a', '/a/b/c'])(
    'throws for the missing path %s and creates nothing',
    (pointer) => {
      const doc = { a: { b: 1 }, list: ['x'] };

      expect(() => setJsonPointer(doc, pointer, 'v')).toThrow(JsonPointerError);
      expect(doc).toEqual({ a: { b: 1 }, list: ['x'] });
    },
  );

  it('does not pollute the prototype through __proto__', () => {
    expect(() => setJsonPointer({}, '/__proto__/polluted', 'v')).toThrow(
      JsonPointerError,
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
