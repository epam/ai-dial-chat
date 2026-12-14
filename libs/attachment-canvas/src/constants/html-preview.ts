/**
 * `postMessage` type `HtmlContent` sends to the document at
 * `HtmlCanvasContent.srcdocHostUrl` once it loads. The message is
 * `{ type: HTML_PREVIEW_FRAME_RENDER_MESSAGE, html: string }`, plus
 * `reportSize: true` when the caller wants the content height back; the host
 * document is expected to accept it only from its parent window and replace
 * itself with `html` (e.g. via `document.write`).
 */
export const HTML_PREVIEW_FRAME_RENDER_MESSAGE = 'dial-html-preview:render';

/**
 * `postMessage` type the host document at `HtmlCanvasContent.srcdocHostUrl`
 * sends to its parent, as `{ type: HTML_PREVIEW_FRAME_SIZE_MESSAGE, height:
 * number }`, after a render message with `reportSize: true`. The parent must
 * accept it only from its own iframe's window and treat `height` as untrusted
 * input, because script inside the rendered HTML can post the same message.
 * Must stay in sync with `HTML_PREVIEW_FRAME_SIZE_MESSAGE` in
 * `apps/chat-api/src/files/html-preview-frame.ts`.
 */
export const HTML_PREVIEW_FRAME_SIZE_MESSAGE = 'dial-html-preview:size';
