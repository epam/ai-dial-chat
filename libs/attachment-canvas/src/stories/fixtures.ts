import { strToU8, zipSync } from 'fflate';

/* Story-only sample content. Everything is generated in memory or inlined:
   no story reads a file API or the network. `fflate` builds the sample DOCX;
   it is a root dependency of the workspace, not a dependency of this lib, and
   `tsconfig.lib.json` keeps this folder out of the published build. */

/** Markdown with the elements the renderer styles: headings, lists, a table, code and a quote. */
export const SAMPLE_MARKDOWN = `# Quarterly report

A short summary with **bold**, _italic_ and \`inline code\`.

## Highlights

- Revenue grew 12% year over year
- Support tickets dropped by a third
- Two regions launched ahead of plan

> Numbers are preliminary until the audit closes.

| Region | Revenue | Growth |
| ------ | ------: | -----: |
| EMEA   |   4.2 M |    +9% |
| APAC   |   3.1 M |   +18% |
| AMER   |   6.8 M |    +7% |

\`\`\`ts
const total = regions.reduce((sum, region) => sum + region.revenue, 0);
\`\`\`
`;

/** The same table serialised back to Markdown, as the "open table in canvas" action produces it. */
export const SAMPLE_MARKDOWN_TABLE = `| Region | Revenue | Growth |
| ------ | ------: | -----: |
| EMEA | 4.2 M | +9% |
| APAC | 3.1 M | +18% |
| AMER | 6.8 M | +7% |
| LATAM | 1.4 M | +22% |`;

/** Plain text with a few paragraphs. */
export const SAMPLE_PLAIN_TEXT = `Meeting notes

1. Review the open action items from last week.
2. Agree on the release date.
3. Assign owners for the migration tasks.

Next sync: Thursday, 10:00.`;

/** An already-parsed JSON value with nesting, arrays and every primitive type. */
export const SAMPLE_JSON = {
  id: 'run-4821',
  status: 'completed',
  durationMs: 1840,
  isCached: false,
  error: null,
  model: { name: 'gpt-4o', temperature: 0.2, tools: ['search', 'calculator'] },
  steps: [
    { name: 'plan', tokens: 312 },
    { name: 'retrieve', tokens: 1204 },
    { name: 'answer', tokens: 508 },
  ],
};

/** A short TypeScript snippet. */
export const SAMPLE_TYPESCRIPT = `import { useState } from 'react';

interface CounterProps {
  initial?: number;
}

export const Counter = ({ initial = 0 }: CounterProps) => {
  const [count, setCount] = useState(initial);

  return (
    <button type="button" onClick={() => setCount((value) => value + 1)}>
      Clicked {count} times
    </button>
  );
};
`;

/** Many lines of code, to exercise scrolling inside the body. */
export const LONG_CODE = Array.from(
  { length: 120 },
  (_, index) =>
    `export const handler${index} = (input: string): string => input.trim() + ':${index}';`,
).join('\n');

/** A self-contained HTML document with inline style and script. */
export const SAMPLE_HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: sans-serif; margin: 0; padding: 24px; background: #f0f4ff; color: #1b2437; }
      h1 { margin: 0 0 8px; font-size: 22px; }
      button { padding: 8px 14px; border: 0; border-radius: 6px; background: #3b5bdb; color: white; cursor: pointer; }
    </style>
  </head>
  <body>
    <h1>Inline HTML preview</h1>
    <p>This page is rendered in a sandboxed frame.</p>
    <button id="counter" type="button">Clicked 0 times</button>
    <script>
      var count = 0;
      document.getElementById('counter').addEventListener('click', function () {
        count += 1;
        this.textContent = 'Clicked ' + count + ' times';
      });
    </script>
  </body>
</html>`;

const toDataUrl = (mimeType: string, text: string): string =>
  `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`;

/** An SVG illustration as a data URL, so the image needs no request. */
export const SAMPLE_IMAGE_URL = toDataUrl(
  'image/svg+xml',
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8ec5fc" />
      <stop offset="1" stop-color="#e0c3fc" />
    </linearGradient>
  </defs>
  <rect width="640" height="400" fill="url(#sky)" />
  <circle cx="500" cy="90" r="44" fill="#fff6a8" />
  <path d="M0 300 L140 170 L240 260 L360 120 L520 290 L640 220 V400 H0 Z" fill="#4c6ef5" />
  <path d="M0 340 L180 250 L300 320 L460 230 L640 330 V400 H0 Z" fill="#364fc7" />
</svg>`,
);

/** A tiny sine-wave WAV (0.6 s) as an object URL for the audio player. */
export const createSampleAudioUrl = (): string => {
  const sampleRate = 8000;
  const sampleCount = Math.round(sampleRate * 0.6);
  const bytes = new Uint8Array(44 + sampleCount * 2);
  const view = new DataView(bytes.buffer);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + sampleCount * 2, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, 'data');
  view.setUint32(40, sampleCount * 2, true);
  for (let index = 0; index < sampleCount; index += 1) {
    const sample = Math.sin((2 * Math.PI * 440 * index) / sampleRate) * 0.3;
    view.setInt16(44 + index * 2, sample * 32767, true);
  }
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
};

/** A small CSV as an object URL, for the spreadsheet viewer. */
export const createSampleCsvUrl = (): string =>
  URL.createObjectURL(
    new Blob(
      [
        [
          'Region,Revenue,Growth',
          'EMEA,4.2,0.09',
          'APAC,3.1,0.18',
          'AMER,6.8,0.07',
          'LATAM,1.4,0.22',
        ].join('\n'),
      ],
      { type: 'text/csv' },
    ),
  );

/** Builds a valid, minimal PDF with one line of text per page. */
export const createSamplePdfBlob = (pageTitles: string[]): Blob => {
  const objects: string[] = [];
  const pageIds = pageTitles.map((_, index) => 4 + index * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pageTitles.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pageTitles.forEach((title, index) => {
    const pageId = pageIds[index];
    const stream = `BT /F1 28 Tf 72 700 Td (${title}) Tj ET\nBT /F1 14 Tf 72 660 Td (Sample page ${index + 1} of ${pageTitles.length}) Tj ET`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${pageId + 1} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
    objects[pageId + 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let document = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = document.length;
    document += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = document.length;
  document += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    document += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  document += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([document], { type: 'application/pdf' });
};

/** A minimal DOCX (heading, paragraphs, a table) as an object URL. */
export const createSampleDocxUrl = (): string => {
  const paragraph = (text: string, style?: string): string =>
    `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
  const cell = (text: string): string =>
    `<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>${paragraph(text)}</w:tc>`;
  const row = (cells: string[]): string =>
    `<w:tr>${cells.map(cell).join('')}</w:tr>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph('Quarterly report', 'Heading1')}${paragraph('Revenue grew in every region this quarter.')}${paragraph('The table below lists the figures.')}<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr>${row(['Region', 'Revenue'])}${row(['EMEA', '4.2 M'])}${row(['APAC', '3.1 M'])}</w:tbl>${paragraph('Prepared by the finance team.')}</w:body></w:document>`;
  const archive = zipSync({
    '[Content_Types].xml': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
    'word/document.xml': strToU8(documentXml),
  });
  return URL.createObjectURL(
    new Blob([archive], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }),
  );
};

/**
 * A stand-in for the host-served bootstrap document of an inline HTML preview.
 * Like the real one (`apps/chat-api/src/files/html-preview-frame.ts`), it
 * waits for the render message from its parent, replaces itself with the HTML
 * it carries and, when asked, reports the content height back.
 */
export const createHtmlBootstrapUrl = (
  renderMessageType: string,
  sizeMessageType: string,
): string =>
  URL.createObjectURL(
    new Blob(
      [
        `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
window.addEventListener('message', function (event) {
  var data = event.data;
  if (event.source !== window.parent || !data || data.type !== ${JSON.stringify(renderMessageType)} || typeof data.html !== 'string') return;
  document.open();
  document.write(data.html);
  document.close();
  if (data.reportSize !== true) return;
  new ResizeObserver(function () {
    window.parent.postMessage({ type: ${JSON.stringify(sizeMessageType)}, height: document.documentElement.offsetHeight }, '*');
  }).observe(document.documentElement);
});
</script></body></html>`,
      ],
      { type: 'text/html' },
    ),
  );
