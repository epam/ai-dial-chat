import { describe, expect, it } from 'vitest';
import {
  extractSvgDocument,
  sanitizeSvg,
  SVG_MAX_BYTES,
} from '../svg/sanitize-svg';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const svg = (inner: string, rootAttributes = `${NS} viewBox="0 0 512 512"`) =>
  `<svg ${rootAttributes}>${inner}</svg>`;
const SHAPE = '<rect width="512" height="512" fill="#123456"/>';

const clean = (input: string): string => {
  const output = sanitizeSvg(input);
  expect(output).toBeDefined();
  return output as string;
};

describe('sanitizeSvg', () => {
  describe('a legitimate icon', () => {
    const icon = svg(
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><clipPath id="c"><circle cx="256" cy="256" r="200"/></clipPath></defs>` +
        `<g clip-path="url(#c)"><rect width="512" height="512" fill="url(#g)"/><path d="M0 0L512 512" stroke="#fff" stroke-width="8"/></g>`,
    );

    it('keeps its shapes, attribute values and local url references', () => {
      const output = clean(icon);
      expect(output).toContain(
        '<rect width="512" height="512" fill="url(#g)">',
      );
      expect(output).toContain('<path d="M0 0L512 512"');
      expect(output).toContain('clip-path="url(#c)"');
      expect(output).toContain('<circle cx="256" cy="256" r="200">');
    });

    it('keeps the case of linearGradient, clipPath and viewBox', () => {
      const output = clean(icon);
      expect(output).toContain('<linearGradient id="g"');
      expect(output).toContain('<clipPath id="c">');
      expect(output).toContain('viewBox="0 0 512 512"');
      expect(output).not.toContain('lineargradient');
      expect(output).not.toContain('clippath');
      expect(output).not.toContain('viewbox');
    });

    it('starts with the namespaced root and ends with its closing tag', () => {
      const output = clean(icon);
      expect(output.startsWith(`<svg ${NS}`)).toBe(true);
      expect(output.endsWith('</svg>')).toBe(true);
    });

    it('drops an XML prolog before the root', () => {
      expect(clean(`<?xml version="1.0" encoding="UTF-8"?>${icon}`)).toBe(
        clean(icon),
      );
    });
  });

  describe('active content is removed', () => {
    it('removes script elements together with their text', () => {
      const output = clean(svg(`<script>alert(1)</script>${SHAPE}`));
      expect(output).not.toMatch(/script|alert/i);
      expect(output).toContain('<rect');
    });

    it('removes on* event handler attributes', () => {
      const output = clean(
        `<svg ${NS} onload="alert(1)"><rect width="1" height="1" onclick="x()" onmouseover="x()"/></svg>`,
      );
      expect(output).not.toMatch(/on[a-z]+=|alert/i);
      expect(output).toContain('<rect');
    });

    it('removes javascript: and data: hrefs', () => {
      const output = clean(
        svg(
          `<linearGradient id="a" xlink:href="javascript:alert(1)"/><linearGradient id="b" href="data:image/svg+xml;base64,AAAA"/>${SHAPE}`,
          `${NS} xmlns:xlink="http://www.w3.org/1999/xlink"`,
        ),
      );
      expect(output).not.toMatch(/javascript|data:|href/i);
    });

    it('removes relative and protocol-relative hrefs and keeps a #fragment', () => {
      const output = clean(
        svg(
          `<linearGradient id="a" href="//evil.example/x"/><linearGradient id="b" href="other.svg"/><linearGradient id="c" href="https://evil.example"/><linearGradient id="d" href="#a"/>${SHAPE}`,
        ),
      );
      expect(output).not.toMatch(/evil|other\.svg/);
      expect(output).toContain('href="#a"');
    });

    it('removes external image and use elements', () => {
      const output = clean(
        svg(
          `<image href="https://example.com/x.png" width="1" height="1"/><use href="https://example.com/x.svg#a"/><use href="#a"/>${SHAPE}`,
        ),
      );
      expect(output).not.toMatch(/<image|<use|example\.com/);
      expect(output).toContain('<rect');
    });

    it('removes SMIL animation elements', () => {
      const output = clean(
        svg(
          `<rect width="1" height="1"><set attributeName="fill" to="red"/><animate attributeName="x" to="9"/><animateMotion path="M0"/><animateTransform attributeName="transform"/><discard/></rect>${SHAPE}`,
        ),
      );
      expect(output).not.toMatch(/<set|<animate|<discard|attributeName/);
    });

    it('removes style elements and their CSS', () => {
      const output = clean(
        svg(`<style>@import url(https://evil.example/a.css);</style>${SHAPE}`),
      );
      expect(output).not.toMatch(/<style|@import|evil/);
    });

    it('removes foreignObject and its HTML content', () => {
      const output = clean(
        svg(
          `<foreignObject width="1" height="1"><div onclick="x()">html</div></foreignObject>${SHAPE}`,
        ),
      );
      expect(output).not.toMatch(/foreignObject|<div|html/i);
    });

    it('removes text elements and the words in them', () => {
      const output = clean(svg(`<text x="0" y="0">hello</text>${SHAPE}`));
      expect(output).not.toMatch(/<text|hello/);
    });
  });

  describe('url() and style values', () => {
    it.each([
      ['fill', 'fill="url(https://example.com/x)"'],
      ['stroke', 'stroke="url(http://example.com/x)"'],
      ['filter', 'filter="url(//example.com/x)"'],
      ['clip-path', 'clip-path="url(https://example.com/x)"'],
      ['mask', 'mask="url(https://example.com/x)"'],
      ['marker-start', 'marker-start="url(https://example.com/x)"'],
      ['a relative reference', 'fill="url(x.svg#a)"'],
      [
        'a mix of local and external',
        'fill="url(#a) url(https://example.com/x)"',
      ],
      ['an unterminated call', 'fill="url(#a"'],
    ])('removes %s that is not a same-document id', (_label, attribute) => {
      const output = clean(svg(`<rect width="1" height="1" ${attribute}/>`));
      expect(output).not.toMatch(/example\.com|x\.svg|url\(#a\s*"/);
      expect(output).toContain('<rect width="1" height="1">');
    });

    it('removes a style with an external url and keeps a local one', () => {
      const output = clean(
        svg(
          `<rect width="1" height="1" style="fill:url(http://example.com/x)"/><rect width="2" height="2" style="fill:url(#g)"/>`,
        ),
      );
      expect(output).not.toContain('example.com');
      expect(output).toContain('style="fill:url(#g)"');
    });

    it.each([
      '@import url(#a);fill:red',
      'fill:red;@IMPORT "x"',
      'width:expression(alert(1))',
      'background:u\\72l(https://example.com/x)',
    ])('removes the style %j', (style) => {
      const output = clean(
        svg(`<rect width="1" height="1" style="${style}"/>`),
      );
      expect(output).not.toMatch(/style=|example\.com|expression|import/i);
    });

    it.each([
      ['fill', 'fill="\\75 rl(https://example.com/p.svg#g)"'],
      ['mask', 'mask="u\\72l(https://example.com/m.svg#m)"'],
      ['stroke', 'stroke="\\000075rl(https://example.com/s.svg#s)"'],
    ])('removes a CSS-escaped url call from %s', (_label, attribute) => {
      const output = clean(svg(`<rect width="1" height="1" ${attribute}/>`));
      expect(output).not.toContain('example.com');
      expect(output).toContain('<rect width="1" height="1">');
    });

    it('sees a url call hidden behind character references', () => {
      const output = clean(
        svg(
          `<rect width="1" height="1" fill="url&#40;https://example.com/x)"/>`,
        ),
      );
      expect(output).not.toContain('example.com');
    });
  });

  describe('structure that is not a plain SVG is rejected, never repaired', () => {
    it('rejects a DOCTYPE with an entity declaration', () => {
      expect(
        sanitizeSvg(`<!DOCTYPE svg [<!ENTITY a "b">]>${svg(SHAPE)}`),
      ).toBeUndefined();
    });

    it('rejects CDATA that holds markup', () => {
      expect(
        sanitizeSvg(svg(`<![CDATA[<script>alert(1)</script>]]>${SHAPE}`)),
      ).toBeUndefined();
    });

    it('rejects text before the root', () => {
      expect(sanitizeSvg(`Here is your icon: ${svg(SHAPE)}`)).toBeUndefined();
    });

    it('rejects text after the root', () => {
      expect(sanitizeSvg(`${svg(SHAPE)} Enjoy!`)).toBeUndefined();
    });

    it('rejects a second root element', () => {
      expect(sanitizeSvg(`${svg(SHAPE)}${svg(SHAPE)}`)).toBeUndefined();
    });

    it('rejects text inside the root', () => {
      expect(sanitizeSvg(svg(`stray ${SHAPE}`))).toBeUndefined();
    });

    it('rejects a root without the SVG namespace', () => {
      expect(
        sanitizeSvg(`<svg viewBox="0 0 1 1">${SHAPE}</svg>`),
      ).toBeUndefined();
    });

    it('rejects a root with another namespace', () => {
      expect(
        sanitizeSvg(`<svg xmlns="http://www.w3.org/1999/xhtml">${SHAPE}</svg>`),
      ).toBeUndefined();
    });

    it('rejects a nested svg element', () => {
      expect(sanitizeSvg(svg(`<svg ${NS}>${SHAPE}</svg>`))).toBeUndefined();
    });

    it('drops a namespace declared on a nested element', () => {
      const output = clean(
        svg(
          `<g xmlns="http://evil.example/ns"><rect width="1" height="1"/></g>`,
        ),
      );
      expect(output).not.toContain('evil.example');
      expect(output.match(/xmlns/g)).toHaveLength(1);
    });

    it('drops namespace prefixes other than xlink on the root', () => {
      const output = clean(
        svg(SHAPE, `${NS} xmlns:evil="http://evil.example/ns"`),
      );
      expect(output).not.toContain('evil');
    });

    it('rejects an HTML document that has no svg root', () => {
      expect(
        sanitizeSvg('<html><body><script>alert(1)</script></body></html>'),
      ).toBeUndefined();
    });

    it('rejects a document whose root is not svg', () => {
      expect(
        sanitizeSvg(`<g ${NS}><rect width="1" height="1"/></g>`),
      ).toBeUndefined();
    });

    it('rejects an empty or non-markup input', () => {
      expect(sanitizeSvg('')).toBeUndefined();
      expect(sanitizeSvg('not an image')).toBeUndefined();
    });
  });

  describe('nothing to draw', () => {
    it('rejects an SVG that only had a text element', () => {
      expect(
        sanitizeSvg(svg('<text x="0" y="0">hello</text>')),
      ).toBeUndefined();
    });

    it('rejects an empty svg', () => {
      expect(sanitizeSvg(svg(''))).toBeUndefined();
    });

    it('rejects shapes that exist only inside definitions', () => {
      expect(
        sanitizeSvg(
          svg('<defs><clipPath id="c"><circle r="1"/></clipPath></defs>'),
        ),
      ).toBeUndefined();
    });
  });

  describe('size', () => {
    it('rejects an input over 1 MB', () => {
      const filler = `<rect width="1" height="1" id="${'a'.repeat(SVG_MAX_BYTES)}"/>`;
      expect(sanitizeSvg(svg(filler))).toBeUndefined();
    });

    it('accepts a large input under the limit', () => {
      const shapes = '<rect width="1" height="1"/>'.repeat(10_000);
      expect(sanitizeSvg(svg(shapes))).toBeDefined();
    });
  });
});

describe('extractSvgDocument', () => {
  it('cuts the document out of a code fence', () => {
    expect(extractSvgDocument('```svg\n<svg a="1"></svg>\n```')).toBe(
      '<svg a="1"></svg>',
    );
  });

  it('cuts the document out of a sentence', () => {
    expect(extractSvgDocument('Sure: <svg></svg> done')).toBe('<svg></svg>');
  });

  it('finds nothing in text without an svg document', () => {
    expect(
      extractSvgDocument('<html><script>x</script></html>'),
    ).toBeUndefined();
    expect(extractSvgDocument('no image')).toBeUndefined();
    expect(extractSvgDocument(undefined)).toBeUndefined();
  });
});
