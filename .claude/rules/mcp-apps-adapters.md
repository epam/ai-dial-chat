---
paths:
  - 'libs/mcp-apps/src/adapters/**'
  - 'libs/mcp-apps/src/utils/mcp-app.ts'
  - 'libs/chat-hooks/src/mcp-apps/**'
  - 'docs/mcp-apps.md'
globs: 'libs/mcp-apps/src/adapters/**,libs/mcp-apps/src/utils/mcp-app.ts,libs/chat-hooks/src/mcp-apps/**,docs/mcp-apps.md'
applyTo: 'libs/mcp-apps/src/adapters/**,libs/mcp-apps/src/utils/mcp-app.ts,libs/chat-hooks/src/mcp-apps/**,docs/mcp-apps.md'
---

# MCP App adapters

Until DIAL Core reports MCP App tool calls natively, each kind of app (quick app, DIAL loop, direct) needs a small, **temporary** adapter that finds its UI tools and reads its tool calls. The design and the table of adapters are in [`docs/mcp-apps.md`](../../docs/mcp-apps.md) ("Temporary adapters"). One adapter must never break another, so keep each one self-contained.

## Rules

- **Kind-specific code lives only in an adapter folder.** The tool-call half is in `libs/mcp-apps/src/adapters/<kind>/`, the discovery half in `libs/chat-hooks/src/mcp-apps/adapters/<kind>/`. Generic files (`libs/mcp-apps/src/utils/mcp-app.ts`, the `useMcpAppTools` hook shell, anything in `apps/chat`) never parse `state`, stages or tool names themselves.
- **No adapter imports another adapter's folder.** Shared helpers go in `libs/mcp-apps/src/utils/` (for example `json.ts`).
- **A tool reads only the calls of its own adapter.** `extractToolCallsForDiscovery` in `libs/mcp-apps/src/adapters/tool-calls.ts` maps the tool's discovery kind to its adapter, and the order in which kinds win a match is `MATCH_ORDER` in `libs/mcp-apps/src/utils/mcp-app.ts`. Change either only together with the tests in the next section.
- **Arguments recovered from display text are never replayed.** An adapter that cannot get the real arguments marks its calls `isDisplayDerived`, and the live re-call ignores them.
- **Every quick-app and DIAL loop adapter file carries the "TEMPORARY … replace when …" comment** right after its imports, naming the assumption it relies on. The direct adapter is not temporary and says so.
- **Keep the docs in step.** Adding, changing or removing an adapter updates the adapters table in `docs/mcp-apps.md` in the same change.

## Adding or removing a kind

Adding a kind needs all of these:

1. the discovery enum member in `libs/mcp-apps/src/types/mcp-apps.ts`;
2. its tool-call extractor, a case in `extractToolCallsForDiscovery`, and its place in `MATCH_ORDER`;
3. its discovery function in `libs/chat-hooks/src/mcp-apps/adapters/<kind>/` and its call in `useMcpAppTools`;
4. one entry in `ADAPTER_CASES` (`libs/mcp-apps/src/adapters/tests/adapter-fixtures.ts`) with samples taken from the agent's real output, names replaced by neutral ones;
5. its row in the adapters table in `docs/mcp-apps.md`.

Removing a kind is the reverse: delete its two folders, its case and its `ADAPTER_CASES` entry, and its docs row.

## Tests

The conformance and matching suite runs every adapter against every other adapter's samples. It checks that an adapter recognizes only its own shape, tolerates missing data, does not modify the message, and that a message carrying two kinds of calls resolves to the same tool in any tool order. It fails when a discovery kind, or a registered tool-call adapter, has no entry in `ADAPTER_CASES`, and it pins the order in which kinds win a match, including `Direct`.

```sh
npm run test:file -- libs/mcp-apps/src/adapters/tests/adapters.conformance.spec.ts libs/mcp-apps/src/utils/tests/mcp-app.matchStability.spec.ts libs/chat-hooks/src/mcp-apps/useMcpAppTools/tests/useMcpAppTools.spec.ts
```
