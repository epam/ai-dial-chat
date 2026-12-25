---
name: figma
description: Design-to-code workflow for Figma designs. Use when the user shares a figma.com URL or asks to implement a Figma design, screen, or component in this repo.
---

# Figma design to code

Turn a Figma frame into code that uses `@epam/ai-dial-ui-kit` 2.0 components and the DIAL theme. Semantics and accessibility matter more than pixel-perfect fidelity. TypeScript, TSX, a11y, RTL, i18n and library-isolation rules apply as usual; this skill adds only what is specific to reading a design.

## 1. Fetch the design

This needs the `figma` MCP server. If it is not connected or not authorized, say so and ask for screenshots or a description — do not guess the design from the URL.

- `figma.com/design/:fileKey/…?node-id=:nodeId` → call `get_design_context` with `fileKey` and `nodeId`, replacing `-` with `:` in the node id. `figma.com/board/:fileKey/…` is FigJam → `get_figjam`.
- Prefer **Code Connect** snippets when the context returns them: they map design components to code components directly.
- Call `get_screenshot` for the same node; step 4 compares against it.
- Look for sibling mobile and desktop frames and follow "Figma alignment" in the `responsive-design` skill.
- List the states the frame shows and the ones it lacks (hover, focus, disabled, loading, empty, error). Ask about missing states that matter instead of inventing them.

## 2. Map the design before writing code

- **Buttons, inputs, popups, menus, tabs, …** — a kit 2.0 component, found with the kit MCP tools `searchEntity` / `getEntityDetails`.
- **Icons** — `@tabler/icons-react` with `stroke={DIAL_KIT_ICON_STROKE}`.
- **Colors** — never a hex from Figma. In `apps/*` a theme utility (`bg-layer-*`, `text-primary`, `text-secondary`, `border-primary`, …); in `libs/*` a `*Colors` field (`.claude/rules/libs.md`). No matching token → ask.
- **Typography** — never a font size from Figma. A kit `dial-*-text` class (`getEntityDetails("typography")`); in `libs/*` the default of a `*ClassName` prop.
- **Layout and spacing** — Tailwind flex/grid and spacing utilities with logical properties; absolute positioning only when flex/grid cannot express the design.
- **Existing patterns** — search `libs/` and `apps/chat/src/components` before building a new component.

State the mapping briefly, including any part the kit does not cover. Do not add a dependency without asking.

## 3. Build

- When the screen renders server-loaded data, build its skeleton in the same change (`.claude/rules/loading-skeleton.md`).
- Every visible string and accessible name goes through i18n (`.claude/rules/all-tsx.md`, `npm run validate:i18n`).
- Put tests next to the code you changed — in the lib or in `apps/chat`.

## 4. Verify

- Run checks through the `lean-verification` skill.
- When the app runs, compare the screen with the Figma screenshot at the widths in the `responsive-design` skill's "Verification" section.
- Report deliberate differences (a kit component that draws slightly differently) separately from defects.
