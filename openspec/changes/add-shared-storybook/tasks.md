Slicing strategy: **vertical**. Slice 1 ships a working shared Storybook with celebrations migrated, so
there is never a second Storybook and the old one is deleted in the same PR. Slices 2-3 add the guards;
slices 4+ add stories per library (or small group) and shrink the coverage baseline. Every slice is
independently mergeable. Verify with the `lean-verification` skill (`npm run verify:changed`; once before
completion `npm run verify:full`); run `npm run validate:docs` and `npm run validate:specs` for any slice that
touches a README, `docs/**` or a spec.

Architecture guard for every task: stories import no `apps/chat` module, app context,
`@epam/ai-dial-chat-api-client`, `server-api` wrapper, storage key, analytics or router; data and callbacks
are props or local mocks. No lib runtime code, prop or export changes to suit Storybook. Relative imports are
extensionless; string enums over literal unions; `/* */` for multi-line comments.

## 1. Slice 1: shared Storybook app and celebrations migration

- [x] 1.1 Create `apps/storybook`: `package.json` (`name: @epam/ai-dial-chat-storybook`, `private`, `license: Apache-2.0`,
      `nx.tags: ["type:fixture"]`, `nx.implicitDependencies` listing the 28 UI libs plus `chat-hooks`, which `preview.ts` imports), `README.md` (H1 equals the
      package name), `eslint.config.mjs`, `tsconfig.json` + `tsconfig.storybook.json` (design D8). Confirm with
      `npm exec nx show project @epam/ai-dial-chat-storybook` which project name Nx reports and that `storybook` and
      `build-storybook` are inferred, then set port 6010 and `outputs`/`inputs` for `build-storybook` in
      `package.json` `nx.targets` as in design D8 (no `dependsOn: ^build`).
      Verification: `npm exec nx show project @epam/ai-dial-chat-storybook --json` lists both targets and no `^build` dependency.
- [x] 1.2 `.storybook/stories.mjs` (+ `.d.mts`) + `main.ts`: generate one `{ directory, files, titlePrefix }` entry per
      `libs/*` folder whose `src` has a story file; framework `@storybook/react-vite`; `viteFinal` adds
      `resolve.conditions: ['@epam/source', ...defaultClientConditions]` and `@tailwindcss/vite`; no
      `viteConfigPath`, no `alias`. Unit test for the title-prefix derivation (`chat-shared` -> `Chat Shared`)
      and for skipping folders without `src` or without a story file.
      Verification: `npm run test:file -- apps/storybook/.storybook/tests/stories.spec.ts`
- [x] 1.3 `.storybook/preview.css` (design D3: theme, preflight, preflight-v3, Storybook `base.css`,
      `libs/*/src` scan including stories, kit `dist/components`, excludes) and `preview.ts` importing
      `@epam/ai-dial-ui-kit/styles.css` before `preview.css`; default `parameters.layout: 'padded'`.
- [x] 1.4 Prove resolution on a clean checkout: delete every `libs/*/dist`, run
      `npm exec nx build-storybook @epam/ai-dial-chat-storybook` with one throwaway story, confirm no lib `build` task
      ran. Check each lib's `vite.config.mts` for plugins or options beyond React/dts and replicate any
      that exist; drop celebrations' four aliases and confirm the build still passes (if the `chat-shared`
      alias is still needed, record the cause in the design D2 and fix the cause, not the alias).
- [x] 1.5 Toolbar: `globalTypes` + decorators for `theme` and `direction` (design D4, D6) in
      `.storybook/{themes,decorators}`; viewport presets `mobile` 390x844 and `desktop` 1440x900.
      `theme/load-dark-theme.ts` fetches `VITE_THEME_COLORS_API_URL` once (cached promise), normalises an array or
      `{ themes }`, and selects `dark` by `id`/`displayName`; `theme/apply-theme.ts` calls `applyThemeColors`
      from `@epam/ai-dial-chat-hooks/utils` on `document.documentElement` and sets `color-scheme`. Add
      `.env.template` for the variable. Confirm the response shape against the chosen themes service.
      Tests (mock `fetch`): both response shapes; `id` and `displayName` matching; no `dark` theme; unset URL
      makes no request and warns once; failed request warns once and keeps light; `dark` then `light` leaves no
      custom property behind; the direction decorator sets `dir` and `lang`.
      Verification: `npm run test:file -- apps/storybook/.storybook/tests/theme.spec.ts`
- [x] 1.6 Visual check in the real Storybook with the Playwright MCP or `run` skill: a kit-only throwaway
      story in light, dark (with the variable set), RTL and `mobile`; confirm a portal-rendered popup is themed; record cold dev
      start and cold `build-storybook` times in the PR description.
      Result (2026-12-16): a throwaway kit `Dropdown` story (open by default) rendered themed in light, in dark + RTL
      (portal menu dark, text and trigger mirrored) and at 375px, with no console warning; the only console error is the
      missing `/favicon.ico` (404). Cold dev start 14.6 s to `index.json` (Vite cache cleared), cold `build-storybook`
      1 m 19 s (`--skip-nx-cache`). The throwaway story was removed.
- [x] 1.7 Move the celebrations stories to the shared app: delete `libs/celebrations/.storybook`,
      `libs/celebrations/tsconfig.storybook.json`, the `tsconfig.storybook.json` reference in
      `libs/celebrations/tsconfig.json`, and the `.storybook` / `storybook-static` lines in its
      `eslint.config.mjs`; keep `src/**/*.stories.tsx`, `src/stories/**` and `src/test-utils/**` where they are.
      Celebrations' sibling-lib `@source` list in the old `preview.css` is covered by D3's `libs/*/src` glob.
- [x] 1.8 Re-point the browser targets: in `libs/celebrations/package.json` replace each
      `dependsOn: ["build-storybook"]` with `@epam/ai-dial-chat-storybook:build-storybook` (four targets) and drop the
      lib's own `build-storybook` `inputs` override; `browser-tests/storybook-harness.mjs` `storybook` path to
      `apps/storybook/storybook-static`; default URLs `http://localhost:6010` stay; replace every hard-coded
      story ID with the `celebrations-` prefixed one (13 distinct ID patterns across
      `celebrations-baseline`, `cat-borrow`, `external-gift-wrapping`, `santa-history-delivery`,
      `new-year-character-motion` and `reindeer-takeoff` specs and the harness). Keep `new-year-scenes--sleigh`
      only inside historical text.
      Verification: `npm exec nx run @epam/ai-dial-celebrations:test-baseline-browser`, then the other six
      `test-*-browser` targets.
      Result (2026-12-16, same machine): `snow-circus`, `baseline` and `external-gift-wrapping` pass; `cat-borrow` passes 23 of 24.
      The remaining failure, `20 interrupted activations ... heap growth`, is not caused by the move: on `89809ab73` with the
      old celebrations Storybook it fails the same way (heap grew 2437040 B > 2136032 B; on this branch 2406916 B > 2143460 B).
      The allowance is the compiled-Cat growth plus 1 MiB, and the scene exceeds it by about 0.3 MB in every capture.
      Follow-up (separate issue): set that allowance from a measured margin.
- [x] 1.9 Update `libs/celebrations/README.md` "Storybook" section and the port-6010 note
      (`npm exec nx storybook @epam/ai-dial-chat-storybook`), and `.claude/skills/celebration-scene-ideas/references/*.md`
      only where they quote a literal path or command.
- [x] 1.10 Slice check: `npm exec nx run-many -t typecheck lint -p @epam/ai-dial-chat-storybook @epam/ai-dial-celebrations`,
      `npm exec nx build-storybook @epam/ai-dial-chat-storybook`, `node --test tools/module-boundaries.spec.mjs`,
      `npm run validate:docs`.

## 2. Slice 2: stories never ship; stories are type-checked

- [x] 2.1 Add the story exclusions (`**/*.stories.{ts,tsx,js,jsx}`, `src/stories/**`) to the `exclude` of
      every `libs/*/tsconfig.lib.json` that lacks them (31 files; celebrations already has them) and keep each
      file's existing entries.
- [x] 2.2 `tools/lib-stories-excluded.spec.mjs`: fail naming any `libs/*/tsconfig.lib.json` without both
      exclusions. Add an `npm run lib:stories-excluded:test` script and run it in the PR `packed_libs` job next
      to the other tool specs.
      Verification: `node --test tools/lib-stories-excluded.spec.mjs`
- [x] 2.3 Prove a built lib ships no story: build `@epam/ai-dial-celebrations` and one other lib after adding
      a throwaway `*.stories.tsx`, assert `dist` has no `*.stories.*` and no `.d.ts` for it; remove the throwaway.
- [x] 2.4 Confirm `apps/storybook`'s inferred `typecheck` target type-checks every lib's stories (add a story
      with a deliberate type error, see it fail, remove it) and that
      `npm run typecheck:targets:test` still passes.
- [x] 2.5 Slice check: `npm run verify:changed`.
      Result (2026-12-16, Windows): typecheck and lint pass. Tests: `chat-hooks` passes (3 shell-based tests now skip on Windows, which has no
      `/bin/sh`); the consumer fixture `verify` passes. A full `@epam/chat-api:test` run cannot finish on this machine, with or
      without this branch: the threads pool segfaults (also on `development`) and the forks pool loses 4 workers
      (`auth.controller.logout`, `deployments.controller.integration`, `external-services.controller`,
      `metadata-generation.icon.integration`). Those four pass alone on both trees; the other 545 files (12623 tests) pass.
- [x] 2.6 Agent guidance: add `.claude/rules/storybook-stories.md` (`paths: libs/*/src/**/*.tsx`) with the obligation that every
      exported component you add or change ships a story (Default, every state, one story per customization surface),
      link it from `AGENTS.md` and the `storybook-stories` skill, expose the skill to Codex with
      `.agents/skills/storybook-stories`, and keep the skill to recipes (about 110 lines, the rest in `references/`) (no `autodocs` tag: the Docs addon is not
      installed; no manual `tsconfig.lib.json` step now that 2.1 and 2.2 guard it; rules owned elsewhere are linked,
      not copied into the skill or `apps/storybook/README.md`).

## 3. Slice 3: CI and the coverage check

- [x] 3.1 `.github/workflows/pr.yml`: replace the commented `build_storybook` block and its
      comment with a `build_storybook` job (design D9), gated by a new `storybook` output of the `changes` job, running
      `npm exec nx run @epam/ai-dial-chat-storybook:build-storybook`; no artifact upload. Confirm the Nx cache key changes
      when a lib source, a story or `tools/tailwind/theme.css` changes (`inputs`, design D8).
- [ ] 3.2 `scripts/validate-story-coverage.mjs` (design D10) using the TypeScript API to list component
      exports of each in-scope lib's entry points, and `scripts/validate-story-coverage.spec.mjs` covering: new
      uncovered component fails; covered baseline entry fails; exemption without `reason` fails; hooks, types,
      enums and utilities are ignored; a `forwardRef`/`memo` export is detected; a lib with no UI is skipped.
      Support `--lib <name>` to list one library's components and their coverage. Add npm scripts
      `validate:stories` and `validate:stories:test`.
      Verification: `npm run validate:stories:test`
- [ ] 3.3 Seed `apps/storybook/story-coverage.baseline.json` with every currently uncovered export (celebrations
      has stories for its components via scenes; list what the script reports, do not hand-edit), and run
      `validate:stories` and `validate:stories:test` in the `validate_agent_docs` job.
- [ ] 3.4 `apps/storybook/README.md` "Writing stories" (design D11), `docs/architecture.md` (tooling row,
      celebrations library-table sentence, Styling bullet, `apps/` tree, `type:fixture` mention), root
      `README.md` (commands and port, tech-stack list). Update every code fence to compile against the current
      API.
      Verification: `npm run validate:docs`
- [ ] 3.5 Slice check: `npm run verify:changed`, `npm run validate:specs`, `npm run validate:stories`.

## 4. Slice 4: small libraries

Per-library task template, applied to each library below (`<lib>`):

1. List the exported components (`npm run validate:stories -- --lib <lib>`); read each component's props and
   states before writing the story.
2. One `*.stories.tsx` per exported component, next to it, no explicit `title` unless grouping needs it, with
   `component`, a default story and the states the component has: empty, loading
   (use the `loading-skeleton` skill; the story drives `isLoading` and lets the kit's skeleton timing run),
   error, disabled, long content / overflow, plus one story per customization surface (`*Colors`,
   `*ClassName`/`*Typography`, `*Styles`, `*Labels`, render-changing props; `.claude/rules/storybook-stories.md`). The
   default story leaves them at their defaults.
3. Check the stories in light/dark, LTR/RTL and `mobile`/`desktop`.
4. Remove the lib's entries from `story-coverage.baseline.json`; the lib README gains one line pointing at
   the shared Storybook.
5. `npm run validate:stories`, `npm exec nx run-many -t typecheck lint -p <lib> @epam/ai-dial-chat-storybook`,
   `npm exec nx build-storybook @epam/ai-dial-chat-storybook`.

- [ ] 4.1 starter-buttons
- [ ] 4.2 mcp-apps
- [ ] 4.3 prompt-editor
- [ ] 4.4 source-panel
- [ ] 4.5 sidebar
- [ ] 4.6 prompts
- [ ] 4.7 conversation-stages

## 5. Slice 5: panels and conversation surfaces

- [ ] 5.1 conversation-messages
- [ ] 5.2 conversation-panel (virtualised list: stories with enough rows to scroll and a long-title row)
- [ ] 5.3 navigation-panel
- [ ] 5.4 onboarding-tour (not in the issue's list)
- [ ] 5.5 share
- [ ] 5.6 quotations

## 6. Slice 6: input and attachment libraries

- [ ] 6.1 attachment-input
- [ ] 6.2 conversation-input (composer, model selector, voice states as props; no real media access)
- [x] 6.3 attachment-canvas (viewers with small inline fixtures; heavy engines stay lazy; if a viewer needs a
      Vite plugin or worker setting, add it once to `viteFinal` and record it in design D2)

## 7. Slice 7: skills, settings and editors

- [ ] 7.1 skills
- [ ] 7.2 skill-editor
- [ ] 7.3 settings-panel
- [ ] 7.4 projects (not in the issue's list)
- [ ] 7.5 toolset-editor

## 8. Slice 8: data-heavy libraries

- [ ] 8.1 builder-form
- [ ] 8.2 publish-panel
- [ ] 8.3 scheduled-tasks
- [ ] 8.4 usage-dashboard (chart components with fixed fixture series)

## 9. Slice 9: catalog

- [ ] 9.1 catalog: cover exported components first; if the exported surface is large, split into 9.1a
      (cards, lists, filters) and 9.1b (details, create flows, dialogs) PRs.

## 10. Slice 10: chat-shared and closing

- [ ] 10.1 chat-shared (`type:shared`: stories may import only shared libs and the kit; file-manager shell
      uses an in-memory fixture, never a real file API)
- [ ] 10.2 Final state: `story-coverage.baseline.json` holds only entries with a `reason`; every in-scope
      library has at least one story; acceptance criteria in `proposal.md` all hold.
- [ ] 10.3 Run the five-axis review (`code-review-and-quality` skill) over the whole change, plus
      `ui-kit-review` and the responsive and RTL checks on a sample of stories per slice.
- [ ] 10.4 Archive: sync delta specs (`shared-storybook` new, `celebrations-library` and
      `celebration-migration-baseline` modified), add `apps/storybook` and the Storybook line to
      `openspec/config.yaml` context, run `npm run validate:specs`.
