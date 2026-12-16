# Story fixtures, PDF and story IDs

## Binary and remote content

Build it in memory; never fetch a real URL. See
`libs/attachment-canvas/src/stories/fixtures.ts`: data URLs for images,
generated WAV/CSV/PDF/DOCX blobs, `URL.createObjectURL` for files, and a blob
bootstrap page for iframes that answers the component's `postMessage`
protocol. Sandboxed iframes with no local equivalent (MCP Apps, visualizers)
point at `about:blank` and show only their pending state.

## PDF

Pass `configurePdfWorker` from a story helper that sets the `pdfjs-dist`
worker from a `?url` import (`src/stories/pdf-worker.ts`). The third-party
stylesheet aliases the PDF viewer needs are already in
`apps/storybook/.storybook/main.ts`; do not add aliases.

## Story IDs

IDs keep every folder segment of the title, lowercase PascalCase without
hyphens, plus the kebab-case export name
(`attachment-canvas-components-attachmentcanvas--load-error`,
`celebrations-halloween-scenes--cat`). Read exact IDs from
`http://localhost:6010/index.json`; never hard-code one without the lib prefix.
An explicit `title` is only for grouping and still gets the prefix.
