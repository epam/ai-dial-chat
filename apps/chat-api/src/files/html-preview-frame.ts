/**
 * `postMessage` type the embedding app sends to hand the preview frame the
 * HTML to render. Must stay in sync with `HTML_PREVIEW_FRAME_RENDER_MESSAGE`
 * in `@epam/ai-dial-attachment-canvas` — `tests/html-preview-frame.spec.ts`
 * fails when they diverge.
 */
export const HTML_PREVIEW_FRAME_RENDER_MESSAGE = 'dial-html-preview:render';

/**
 * `postMessage` type the bootstrap sends to its parent to report the rendered
 * content height. Must stay in sync with `HTML_PREVIEW_FRAME_SIZE_MESSAGE` in
 * `@epam/ai-dial-attachment-canvas` — `tests/html-preview-frame.spec.ts` fails
 * when they diverge.
 */
export const HTML_PREVIEW_FRAME_SIZE_MESSAGE = 'dial-html-preview:size';

/**
 * Measuring script appended after the rendered HTML when the render message
 * carries `reportSize: true`. It observes the document element and posts its
 * height to the parent, at most once per animation frame. Built only from the
 * constants above: no value from the render message is ever placed in it.
 */
export const HTML_PREVIEW_FRAME_SIZE_SCRIPT = `<script>
(function () {
  var isPending = false;
  var report = function () {
    isPending = false;
    var height = document.documentElement.offsetHeight;
    if (typeof height !== 'number' || !isFinite(height)) return;
    window.parent.postMessage({ type: '${HTML_PREVIEW_FRAME_SIZE_MESSAGE}', height: height }, '*');
  };
  new ResizeObserver(function () {
    if (isPending) return;
    isPending = true;
    requestAnimationFrame(report);
  }).observe(document.documentElement);
})();
</script>`;

/**
 * The measuring script as a JavaScript string literal safe to embed in the
 * bootstrap's own inline script: `<` is escaped so the literal cannot close
 * that script element.
 */
const SIZE_SCRIPT_LITERAL = JSON.stringify(
  HTML_PREVIEW_FRAME_SIZE_SCRIPT,
).replace(/</g, '\\u003c');

/**
 * Static bootstrap document for previewing HTML that has no file URL (an
 * attachment carried inline as `data`, or other in-memory content).
 *
 * Rendering such HTML through `srcdoc` makes the frame inherit the chat
 * shell's enforced CSP, which refuses its inline `<style>`/`<script>`. This
 * document is instead loaded via `src=`, so it carries its own response-level
 * policy (`createHtmlPreviewCspHeader`, including `sandbox allow-scripts`).
 * It waits for exactly one render message from its parent window and then
 * replaces itself with that HTML via `document.write`, which keeps the same
 * document — and therefore the same relaxed, sandboxed CSP — rather than
 * navigating to a new one. When the render message carries `reportSize: true`
 * a fixed measuring script is appended after the HTML (see
 * `HTML_PREVIEW_FRAME_SIZE_SCRIPT`) and `<!doctype html>` is put in front of
 * HTML that has none; the response headers are unchanged.
 *
 * The doctype matters because the written HTML decides the document mode, not
 * this bootstrap's own doctype: without one the page renders in quirks mode,
 * where `body` stretches to the frame height and the measured height follows
 * the frame instead of the content.
 */
export const HTML_PREVIEW_FRAME_DOCUMENT = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
(function () {
  var onMessage = function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (data == null || data.type !== '${HTML_PREVIEW_FRAME_RENDER_MESSAGE}' || typeof data.html !== 'string') return;
    window.removeEventListener('message', onMessage);
    var html = data.html;
    if (data.reportSize === true) {
      if (!/^\\s*<!doctype/i.test(html)) html = '<!doctype html>' + html;
      html += ${SIZE_SCRIPT_LITERAL};
    }
    document.open();
    document.write(html);
    document.close();
  };
  window.addEventListener('message', onMessage);
})();
</script>
</body>
</html>
`;
