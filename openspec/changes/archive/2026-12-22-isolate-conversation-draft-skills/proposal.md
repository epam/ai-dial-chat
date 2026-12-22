## Why

Switching chats could leave an inactive skill chip over the empty input's placeholder. Selecting a skill and immediately leaving could also lose the inserted text.

## What Changes

- Clear the outgoing chat's active mentions before restoring the incoming draft.
- Save the text inserted by a skill selection together with its skill references, even when the user types nothing else.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `conversation-draft-persistence` — isolate active mentions by conversation and preserve menu insertions across navigation.

## Impact

Follow the existing composer adapter in `apps/chat/src/hooks/conversation/useComposerDraftWiring.ts:43`. The change stays in the chat app and uses the existing skill overlay and draft store. It adds no strings, providers, shared library APIs or storage migrations. Reverting the adapter changes restores the previous behavior.
