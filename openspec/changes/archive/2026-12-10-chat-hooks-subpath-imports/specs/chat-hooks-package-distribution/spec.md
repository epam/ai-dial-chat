## ADDED Requirements

### Requirement: In-repo consumers import scoped entries only

Code under `apps/chat/src` and `libs/toolset-editor/src`, tests included, SHALL import `@epam/ai-dial-chat-hooks` only through its scoped entries (`@epam/ai-dial-chat-hooks/<entry>`), never through the bare root specifier. This covers static imports, `vi.mock`, namespace imports and `typeof import(…)`. A `no-restricted-imports` `paths` entry in `eslint.config.mjs` SHALL reject the bare root in those files, and `tools/module-boundaries.spec.mjs` SHALL prove it.

The root entry SHALL remain published unchanged for external hosts.

#### Scenario: A root import in the app fails lint

- **WHEN** a file under `apps/chat/src` adds `import { useMessageSelectionReply } from '@epam/ai-dial-chat-hooks';`
- **THEN** `eslint` reports `no-restricted-imports` with a message that names the scoped entries

#### Scenario: A scoped import is allowed

- **WHEN** the same file imports `useMessageSelectionReply` from `@epam/ai-dial-chat-hooks/conversation`
- **THEN** `eslint` reports nothing for that import
