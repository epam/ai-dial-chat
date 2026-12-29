# Inline HTML widgets

An **inline HTML widget** is an HTML attachment that DIAL Chat draws inside the assistant message that carries it, instead of as a file tile. An agent returns a small report, chart or form-less dashboard as HTML, and the user sees it in place, with **Open in canvas** and **Download** buttons in its header.

This page is the contract for agent authors: how to mark an attachment, what the HTML may do, how tall the widget gets, and when the chat shows it. Operators only need the flag described in [When a widget appears](#when-a-widget-appears).

## Marking an attachment

Set the attachment's `type` to `text/html;profile=dial-inline`.

- The base type must be `text/html` and the `profile` parameter must equal `dial-inline` exactly: a space-separated list such as `profile="dial-inline other"` is not a widget, and if the parameter is repeated the last one wins. Case and spaces around the value are ignored, and other parameters (such as `charset=utf-8`) do not matter: `Text/HTML; charset=utf-8; Profile="dial-inline"` is a widget.
- Plain `text/html` and `text/html;profile=mcp-app` are **not** widgets. They stay ordinary attachments.
- A client that ignores the parameter still sees an HTML attachment, so the same message works in other DIAL clients.

## Supplying the HTML

The attachment follows the DIAL `MessageAttachment` shape (`type`, `title`, and either `url` or `data`). An attachment with neither `url` nor `data` is never a widget. The contract is `url` or `data`; the chat also happens to read the text from a DIAL file id in `reference_url` when `url` is not one, or from a project file id in `url`, but do not rely on that.

| Field   | Meaning                                                                                                                                                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `type`  | `text/html;profile=dial-inline`.                                                                                                                                                                                                                                   |
| `title` | Shown in the widget header and used as the title of its frame. The file name of the download is the title, with `.html` added when it has no file extension. With no title the frame is titled "HTML content".                                                     |
| `url`   | A DIAL file id such as `files/{bucket}/{path}.html`. The chat fetches it through its own backend as the signed-in user, so the user must be able to read the file. If none of those is a readable file id, the widget has no text and the attachment stays a tile. |
| `data`  | The HTML itself, **base-64 encoded** (UTF-8 text). If the string is not valid base-64 the chat uses it as raw text, but agents should send base-64: that is what the DIAL attachment contract defines for `data`.                                                  |

Use either `url` or `data`, not both. Minimal assistant message with a stored file:

```json
{
  "role": "assistant",
  "content": "Here is the quarterly summary.",
  "custom_content": {
    "attachments": [
      {
        "type": "text/html;profile=dial-inline",
        "title": "Quarterly sales.html",
        "url": "files/<bucket>/reports/quarterly-sales.html"
      }
    ]
  }
}
```

The same widget carried inline (the `data` value is the base-64 of the example HTML below):

```json
{
  "role": "assistant",
  "content": "Here is the quarterly summary.",
  "custom_content": {
    "attachments": [
      {
        "type": "text/html;profile=dial-inline",
        "title": "Quarterly sales",
        "data": "PGRpdiBzdHlsZT0iZm9udC1mYW1pbHk6c2Fucy1zZXJpZjtwYWRkaW5nOjE2cHgiPgo8aDIgc3R5bGU9Im1hcmdpbjowIDAgOHB4Ij5RdWFydGVybHkgc2FsZXM8L2gyPgo8cCBpZD0idG90YWwiPlRvdGFsOiAwPC9wPgo8c2NyaXB0PmRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCJ0b3RhbCIpLnRleHRDb250ZW50PSJUb3RhbDogIitbMTIwLDgwLDQ1XS5yZWR1Y2UoZnVuY3Rpb24oYSxiKXtyZXR1cm4gYStiO30sMCk7PC9zY3JpcHQ+CjwvZGl2Pg=="
      }
    ]
  }
}
```

A self-contained HTML document that follows every rule on this page: inline style and script, no external resources, and a height set by its content.

```html
<div style="font-family:sans-serif;padding:16px">
  <h2 style="margin:0 0 8px">Quarterly sales</h2>
  <p id="total">Total: 0</p>
  <script>
    document.getElementById('total').textContent =
      'Total: ' +
      [120, 80, 45].reduce(function (a, b) {
        return a + b;
      }, 0);
  </script>
</div>
```

### Size limit

The HTML text may be at most 1 MiB (1,048,576 characters after decoding). A larger text, an empty or whitespace-only text, or an attachment with no text to read, is not drawn as a widget: it stays in the message as an ordinary attachment tile. A file that cannot be fetched (for example the user may not read it) still gets the widget frame, with the message "Failed to load HTML content" and the **Open in canvas** and **Download** buttons.

## When a widget appears

- The operator must set `INLINE_HTML_WIDGETS_ENABLED=true` on the chat backend. It is off by default, is read once at startup and cannot be changed from the managed configuration (it is a security setting). Only `true`, `1` and `yes` turn it on; any other value, including an empty one, leaves it off. See [`apps/chat-api/README.md`](../apps/chat-api/README.md).
- With the flag off, a `text/html;profile=dial-inline` attachment is shown as an ordinary file tile, like any other `text/html` attachment.
- Widgets are drawn only in assistant messages. A message that is still streaming shows its attachments as tiles; the widget replaces the tile when the message finishes. The same holds for a message loaded from history and for a shared or published conversation. An attachment in a user message is never a widget.
- Several widgets in one message appear one under another, in attachment order, below the message text. Other attachments keep their tiles.

## What the HTML can do

The HTML is rendered as given: the chat does not sanitize it. It runs in an iframe with `sandbox="allow-scripts"` and no other sandbox token, so its origin is opaque, and it is served by the chat's HTML-preview bootstrap page under the same Content-Security-Policy as an HTML preview in the canvas (`createHtmlPreviewCspHeader` in `apps/chat-api/src/config/csp.ts`).

**Allowed**

- Inline `<script>` and `<style>`, and `style` attributes.
- Images from `data:` and `blob:` URLs, and from `https:` origins listed in `CONTENT_IMAGE_ALLOWED_ORIGINS` (empty by default, so no external image loads). Audio and video from `data:` and `blob:` URLs only; fonts from `data:` URLs only.
- Stylesheets from `<style>` elements only: network stylesheets (`<link rel="stylesheet">`), network fonts and network media are blocked, so inline the CSS and embed assets as `data:` URLs.
- Requesting an image from an allowed host tells that host the widget was opened.

**Not possible**

- External scripts, even from `https:`: only inline scripts are allowed.
- `fetch`, XHR, WebSocket, EventSource and any other network request from script (`connect-src 'none'`).
- Submitting forms, opening popups or windows, `alert`, `confirm` and other modal dialogs, nested frames and workers.
- Navigating or touching the chat page. The widget cannot read the chat's cookies, `localStorage`, `sessionStorage` or DOM; accessing `localStorage` throws.

There is no bridge from the widget to the chat: it cannot send a prompt, read the conversation or call a tool. Anything the widget needs must be in its HTML. A widget can draw something that looks like chat controls, but only inside its own bordered frame.

## Height

The body of the widget is as tall as its content, never shorter than 100 px and never taller than 50% of the viewport height (`50dvh`). Content taller than that scrolls inside the frame.

- The chat measures the height of the document's root element and the frame follows it as the content changes.
- **Avoid viewport units** (`vh`, `dvh`), `min-height: 100vh` and `height: 100%` on the root. They make the content follow the frame instead of the other way round, so the widget stays at 100 px or grows to the 50% cap instead of fitting its content.
- A page without `<!doctype html>` gets one added in front of it, so the page renders in standards mode. Without it the browser would use quirks mode, where the page stretches to the frame height and the widget would always grow to the 50% cap. Write your own doctype if you need a specific one.
- The measuring script is added after your HTML. If your markup leaves a `<script>`, `<style>`, `<textarea>` or `<!--` unclosed, the browser reads it as part of that element and the measuring script never runs: the widget then stays at the 100 px minimum and the content scrolls inside it.

## Open in canvas and Download

The header has a toolbar named "HTML content actions" with two buttons.

- **Open in canvas** opens the same attachment in the canvas HTML viewer, under the same security policy. While it is open there, the widget body shows "Opened in canvas" instead of the frame. The frame is removed while the canvas shows the attachment and loaded again when the canvas closes, so script state and scroll position inside the widget are lost.
- **Download** saves the HTML as a file named after the title, with `.html` added when the title has no extension.

## Where it is implemented

- The marker check, `isInlineHtmlWidgetMime`, and `parseMimeType` are in `libs/chat-shared/src/utils/mime-type.ts`.
- `partitionInlineHtmlWidgets` and `resolveInlineHtmlWidgetText` (the text read, with the 1 MiB limit) are in `libs/chat-hooks/src/files/`.
- The widget is `HtmlInlinePreview` in `@epam/ai-dial-attachment-canvas`, drawn in `InlinePreviewFrame` from `@epam/ai-dial-chat-shared`, the same frame as the MCP App and visualizer inline previews.
- `apps/chat` decides which attachments become widgets (`useInlineHtmlWidgets`, with the flag read in `ConversationView`) and fills the labels and actions (`MessageHtmlInlinePreview`).
- The bootstrap page and its measuring script are in `apps/chat-api/src/files/html-preview-frame.ts`.
