import { describe, expect, it } from 'vitest';
import { AttachmentType } from '../../types/attachment';
import { INLINE_HTML_WIDGET_MIME_TYPE, MIMEType } from '../../types/mime-type';
import {
  getAttachmentTypeFromMime,
  getBaseMimeType,
  inferMimeTypeFromPath,
  isInlineHtmlWidgetMime,
  normalizeMimeType,
  parseMimeType,
} from '../mime-type';

describe('inferMimeTypeFromPath', () => {
  it.each(['constructor', '__proto__'])('ignores inherited key %s', (key) => {
    expect(inferMimeTypeFromPath('file.' + key)).toBeUndefined();
  });

  it.each([
    ['agents/analyzer.md', MIMEType.Markdown],
    ['notes.markdown', MIMEType.Markdown],
    ['readme.txt', MIMEType.Plain],
    ['index.html', MIMEType.HTML],
    ['page.htm', MIMEType.HTML],
    ['app.xhtml', MIMEType.XHTML],
    ['styles.css', MIMEType.CSS],
    ['app.js', MIMEType.JavaScript],
    ['app.tsx', MIMEType.TypeScript],
    ['data.csv', MIMEType.CSV],
    ['data.json', MIMEType.JSON],
    ['data.jsonl', MIMEType.JSON],
    ['doc.xml', MIMEType.XML],
    ['report.pdf', MIMEType.PDF],
    ['archive.zip', MIMEType.ZIP],
    ['archive.gz', MIMEType.GZIP],
    ['script.py', MIMEType.Plain],
    ['photo.jpg', MIMEType.JPEG],
    ['photo.jpeg', MIMEType.JPEG],
    ['image.png', MIMEType.PNG],
    ['image.gif', MIMEType.GIF],
    ['image.webp', MIMEType.WebP],
    ['image.bmp', MIMEType.BMP],
    ['icon.svg', MIMEType.SVG],
    ['track.mp3', MIMEType.MP3],
    ['track.wav', MIMEType.WAV],
    ['track.ogg', MIMEType.OGG],
  ])('infers %s as %s', (path, expected) => {
    expect(inferMimeTypeFromPath(path)).toBe(expected);
  });

  it('is case-insensitive on the extension', () => {
    expect(inferMimeTypeFromPath('REPORT.PDF')).toBe(MIMEType.PDF);
  });

  it('ignores a query string or fragment when inferring the extension', () => {
    expect(inferMimeTypeFromPath('report.pdf?download=1#page=2')).toBe(
      MIMEType.PDF,
    );
  });

  it('returns undefined for an unrecognized extension', () => {
    expect(inferMimeTypeFromPath('archive.7z')).toBeUndefined();
  });

  it('returns undefined for a path with no extension', () => {
    expect(inferMimeTypeFromPath('Dockerfile')).toBeUndefined();
  });
});

describe('getAttachmentTypeFromMime', () => {
  it('classifies an image/* MIME type as Image', () => {
    expect(getAttachmentTypeFromMime('image/png')).toBe(AttachmentType.Image);
  });

  it('classifies an audio/* MIME type as Audio', () => {
    expect(getAttachmentTypeFromMime('audio/mpeg')).toBe(AttachmentType.Audio);
  });

  it('classifies everything else as File', () => {
    expect(getAttachmentTypeFromMime('text/markdown')).toBe(
      AttachmentType.File,
    );
    expect(getAttachmentTypeFromMime(undefined)).toBe(AttachmentType.File);
  });

  it('ignores parameters and case when classifying', () => {
    expect(getAttachmentTypeFromMime('image/png; charset=binary')).toBe(
      AttachmentType.Image,
    );
    expect(getAttachmentTypeFromMime('Audio/MPEG;x=1')).toBe(
      AttachmentType.Audio,
    );
    expect(getAttachmentTypeFromMime('text/html;profile=dial-inline')).toBe(
      AttachmentType.File,
    );
  });
});

describe('parseMimeType', () => {
  it('returns the base type with no params for a bare type', () => {
    expect(parseMimeType('text/html')).toEqual({
      baseType: 'text/html',
      params: {},
    });
  });

  it('lower-cases the base type and params and tolerates whitespace and quotes', () => {
    expect(
      parseMimeType('  Text/HTML ; charset=UTF-8 ;  Profile = "Dial-Inline" '),
    ).toEqual({
      baseType: 'text/html',
      params: { charset: 'utf-8', profile: 'dial-inline' },
    });
  });

  it('keeps a semicolon that is inside a quoted value', () => {
    expect(parseMimeType('text/html; title="a;b"; profile=x').params).toEqual({
      title: 'a;b',
      profile: 'x',
    });
  });

  it('drops parameters without a name or without a value separator', () => {
    expect(parseMimeType('text/html; ; =x; flag; a=b').params).toEqual({
      a: 'b',
    });
  });

  it('keeps the last value of a repeated parameter', () => {
    expect(
      parseMimeType('text/html; profile=mcp-app; profile=dial-inline').params,
    ).toEqual({ profile: 'dial-inline' });
  });

  it('returns an empty base type for a blank input', () => {
    expect(parseMimeType('')).toEqual({ baseType: '', params: {} });
  });
});

describe('isInlineHtmlWidgetMime', () => {
  it.each([
    'text/html;profile=dial-inline',
    INLINE_HTML_WIDGET_MIME_TYPE,
    'Text/HTML; charset=utf-8; Profile="dial-inline"',
    ' text/html ; PROFILE = DIAL-INLINE ',
    'text/html; profile=mcp-app; profile=dial-inline',
  ])('treats %s as an inline widget', (type) => {
    expect(isInlineHtmlWidgetMime(type)).toBe(true);
  });

  it.each([
    'text/html',
    'text/html;profile="dial-inline other"',
    'text/html; profile=dial-inline; profile=mcp-app',
    'text/html;profile=mcp-app',
    'text/html; charset=utf-8',
    'text/plain;profile=dial-inline',
    'application/xhtml+xml;profile=dial-inline',
    '',
    undefined,
  ])('does not treat %s as an inline widget', (type) => {
    expect(isInlineHtmlWidgetMime(type)).toBe(false);
  });
});

describe('getBaseMimeType', () => {
  it('lowercases the type and strips parameters and surrounding whitespace', () => {
    expect(getBaseMimeType('  Application/JSON; charset=utf-8 ')).toBe(
      'application/json',
    );
  });

  it('leaves an alias unresolved', () => {
    expect(getBaseMimeType('text/json')).toBe('text/json');
  });
});

describe('normalizeMimeType', () => {
  it.each([
    ['text/json', 'application/json'],
    ['TEXT/JSON', 'application/json'],
    ['text/json; charset=utf-8', 'application/json'],
    ['text/xml', 'application/xml'],
    ['application/javascript', 'text/javascript'],
    ['application/x-zip-compressed', 'application/zip'],
    ['image/jpg', 'image/jpeg'],
    ['audio/mp3', 'audio/mpeg'],
  ])('resolves %s to %s', (input, expected) => {
    expect(normalizeMimeType(input)).toBe(expected);
  });

  it('returns a canonical type unchanged', () => {
    expect(normalizeMimeType('application/json')).toBe('application/json');
    expect(normalizeMimeType('application/pdf')).toBe('application/pdf');
  });

  it('leaves wildcards and unknown types alone', () => {
    expect(normalizeMimeType('text/*')).toBe('text/*');
    expect(normalizeMimeType('*/*')).toBe('*/*');
    expect(normalizeMimeType('application/x-made-up')).toBe(
      'application/x-made-up',
    );
  });
});
