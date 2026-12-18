## MODIFIED Requirements

### Requirement: Storybook covers every scene and decor behaviour

The library's stories SHALL be rendered by the workspace's shared Storybook (`apps/storybook`, capability `shared-storybook`) under the `Celebrations` title prefix; the library SHALL NOT own a `.storybook` folder, a `tsconfig.storybook.json` or `storybook`/`build-storybook` targets of its own. There SHALL be one story per `HalloweenScene` and `NewYearScene` member, a story per event decor, a story per `HalloweenDecorBehavior`, and a provider playground whose controls toggle scenes, decor behaviours and the secret phrase. Scene stories SHALL render inside a fixture host page that carries every anchor (composer, starter list, a history container with conversation links, a welcome region) and passes them through `anchors`, so interface-borrowing scenes show their full story; stories SHALL offer a reduced-motion variant. A unit test (`libs/celebrations/src/stories/tests/story-coverage.spec.ts`) SHALL fail when any scene or decor behaviour member lacks a story. The PR workflow SHALL build the shared Storybook in its `build_storybook` job, and the `typecheck` job SHALL type-check every celebrations story through `apps/storybook`'s story TypeScript project. The lib's `*-browser` targets SHALL depend on `@epam/ai-dial-chat-storybook:build-storybook`. The built Storybook SHALL NOT be deployed.

#### Scenario: A new scene without a story

- **WHEN** a member is added to `HalloweenScene` and no story references it
- **THEN** the story-coverage test fails

#### Scenario: A broken celebrations story fails the PR

- **WHEN** a pull request changes a celebrations story so that it fails to compile or bundle
- **THEN** the PR workflow's `typecheck` job or `build_storybook` job fails

#### Scenario: Celebrations stories appear under their prefix

- **WHEN** the shared Storybook is served
- **THEN** the scene stories are listed under `Celebrations`, for example with the ID `celebrations-new-year-scenes--penguin-star`
