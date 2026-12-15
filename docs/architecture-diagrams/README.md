# Architecture Diagrams (C4)

C4 diagrams of AI DIAL Chat, from the whole system down to the components of
each container. They summarize [`../architecture.md`](../architecture.md);
when a diagram and that document disagree, the document and the code win, and
the diagram needs fixing.

Each `.mmd` file is a standalone Mermaid source. The SVG next to it is what
this page embeds. Notation follows [C4](https://c4model.com): dark blue is a
person, blue is this system or one of its containers, light blue is a
component, grey is an external system, and a dashed outline is a test or
fixture container.

| Source                                                         | Level           | Shows                                                           |
| -------------------------------------------------------------- | --------------- | --------------------------------------------------------------- |
| [`01-system-context.mmd`](./01-system-context.mmd)             | 1 — Context     | Users, embedding hosts and the external systems Chat depends on |
| [`02-containers.mmd`](./02-containers.mmd)                     | 2 — Containers  | SPA, BFF, MCP App sandbox, overlay and their protocols          |
| [`03-components-frontend.mmd`](./03-components-frontend.mmd)   | 3 — Components  | `apps/chat` layers and the `@epam/*` libraries it composes      |
| [`04-components-backend.mmd`](./04-components-backend.mmd)     | 3 — Components  | `apps/chat-api` pipeline, guards, domain modules, DIAL clients  |
| [`05-library-layers.mmd`](./05-library-layers.mmd)             | 3 — Code layout | `type:*` tags and the import directions lint allows             |
| [`06-dynamic-send-message.mmd`](./06-dynamic-send-message.mmd) | Dynamic         | Sending a message and streaming the answer                      |

---

## 1. System context

AI DIAL Chat is one web application in front of DIAL Core. Users reach it in a
browser, directly or inside a third-party page through the overlay. Everything
model-related, all storage, sharing and publication go through DIAL Core; the
other external systems are optional or serve branding and content.

![System context](./01-system-context.svg)

## 2. Containers

The browser runs the React SPA. It talks only to the NestJS BFF, which serves
the SPA itself, owns the OIDC session in an encrypted cookie and calls DIAL
Core with the user's token. The MCP App sandbox runs on its own origin so tool
HTML never shares the chat origin. Three images ship together: `ai-dial-chat`
(BFF with the SPA and overlay sandbox), `ai-dial-chat-bff` (BFF only) and
`ai-dial-chat-mcp-app-sandbox`.

![Containers](./02-containers.svg)

## 3. Components — Chat SPA

Pages and components render feature libraries and call app hooks; only hooks,
context providers and `server-api` send requests, and only `server-api` calls
`fetch`. Libraries know nothing about routes, auth or the backend: the app
passes them data, labels, colors and an already-configured API client.

![Chat SPA components](./03-components-frontend.svg)

## 4. Components — Chat API (BFF)

Every request passes the HTTP pipeline and the global guards (session, CSRF,
feature flags) before reaching a domain module. Domain modules reach DIAL Core
and DIAL Analytics through the shared SDK clients in `dial/`; themes, content
sources and the identity provider are called directly by their own modules.

![Chat API components](./04-components-backend.svg)

## 5. Library layers

Each Nx project carries one `type:*` tag, and `@nx/enforce-module-boundaries`
allows only the solid edges. The two dashed edges are allowed but limited by
`no-restricted-imports`. `tools/module-boundaries.spec.mjs` proves the
forbidden edges fail.

![Library layers](./05-library-layers.svg)

## 6. Dynamic — sending a message

The client channel opens on demand with the first completion. The BFF picks the
Chat Completions or Responses API for the deployment, relays the stream as SSE
and saves the conversation itself, so a generation finishes even when the
browser leaves. A lost or silent stream is recovered through
`completions/attach`.

![Sending a message](./06-dynamic-send-message.svg)

---

## Regenerating the SVGs

Edit the `.mmd`, then from the repository root:

```bash
cd docs/architecture-diagrams
for f in *.mmd; do
  npx -y @mermaid-js/mermaid-cli -i "$f" -o "${f%.mmd}.svg" -b transparent
done
```

Commit the `.mmd` and the regenerated `.svg` together. In a `sequenceDiagram`,
`;` ends a statement, so do not use it inside message or note text.
