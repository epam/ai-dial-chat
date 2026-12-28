# Create ticket — from spec (Mode B)

Read this when Step 0 in `SKILL.md` picks Mode B, or when an update (Mode C) takes its new details from an openspec change.

Build the ticket from the openspec change(s) rather than free description. This produces a **User Story + Acceptance Criteria + Definition of Done** body, then flows through the normal pipeline (type, labels, priority, assignee, preview, create) so the ticket still gets its type, the project and an assignee.

## B1 — Locate the change

- If the user passed a specific `openspec/changes/...` folder path → use it, skip discovery.
- Otherwise discover changes introduced on the current branch against the repo's base branch (`origin/development` — NOT `main`):

  ```bash
  git diff --name-only $(git merge-base HEAD origin/development) -- openspec/
  ```

- If no openspec files are found on the branch → tell the user and offer to fall back to Mode A (from discussion). Do not stop silently.

## B2 — Read the spec content

For each changed change folder, read (in priority order, all that exist, in parallel):

1. `proposal.md` — primary: Why, What Changes, Capabilities, Impact
2. `design.md` — supplementary detail
3. `tasks.md` — acceptance-criteria hints (checked `- [x]` = delivered scope)
4. `.openspec.yaml` — metadata (title, status)

Also read any `specs/*` files in the diff (`openspec/changes/<name>/specs/` or `openspec/specs/`).

## B3 — Synthesise the draft (feeds Step 2)

- **Title** — from `.openspec.yaml` title or the proposal heading, under 80 chars.
- **Type** — derive from the change (default Feature; use Bug/Task if the spec is clearly a fix or engineering task). Confirm in Step 1.
- **Summary body** — structured as:

  ```markdown
  #### User Story

  **As a** <persona — end user; "developer" only for tooling/infra>
  **I want to** <one action derived from "What Changes" / capability>
  **So that** <business value from "Why">

  #### Acceptance Criteria

  - <concise, testable, present-tense: "User can …", "When …, then …"> (aim for 4–8)

  #### Definition of Done

  - <delivered scope from checked tasks.md items + repo defaults: tests, i18n, RTL, docs where relevant>
  ```

Use this as the Step 2 draft, then continue in `SKILL.md` at **Step 1** (confirm type) → **Step 3** onward. Skip Step 2a code research (the spec already is the research) unless the user asks.
