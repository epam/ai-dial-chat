---
paths:
  - 'libs/*/src/**/*.tsx'
applyTo: 'libs/*/src/**/*.tsx'
---

# Storybook stories

One Storybook (`apps/storybook`) shows every UI lib. A story is how a reviewer
and the next author see a component in isolation, so it changes with the
component. How to write, run and check one is in the `storybook-stories` skill;
this rule is the obligation.

## Every exported component ships a story

A change that adds or changes an exported component of a lib (anything
reachable from a `src/index.ts` or a sub-entry) adds or updates its
`*.stories.tsx` in the same change. The story file sits next to the component
and covers:

- **Default**, with realistic args.
- **Every state the component has**: empty, loading, error, disabled or
  read-only, long content or overflow, selected or active.
- **One story per customization surface**, so a host can see what it may
  override:
  - `*Colors`
  - `*ClassName` / `*Typography`
  - `*Styles`
  - `*Labels` (for example a long translation)
  - props that change what renders (`isMobile`, `codeBlockTheme`, a variant)

Light/dark and LTR/RTL come from the Storybook toolbar, not from extra stories.

Internal components get a story only when they are worth seeing alone. Hooks,
types, enums and utilities get none.

## A story is lib code

It is linted under the lib's `type:*` tag and the library isolation rule in
`AGENTS.md`: props and local mocks only, no `apps/chat`, API client, storage
key, analytics or network. If the component cannot render without host code,
report it; do not patch the lib to suit the story.

## Coverage of a whole lib

A lib that has no stories yet is covered by the per-lib tasks in
`openspec/changes/add-shared-storybook/tasks.md` and, once task 3.2 lands, by the
`validate:stories` ratchet. This rule covers what you touch; those cover what is
missing.
