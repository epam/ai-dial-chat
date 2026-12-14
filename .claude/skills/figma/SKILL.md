---
name: figma
description: Design-to-code workflow for Figma designs. Use when the user shares a Figma URL or asks to implement a design into the codebase.
---

# Figma Design-to-Code

## Overview

Translate Figma designs into production-ready React components that match project conventions: React 19, Tailwind CSS, TypeScript, and `@epam/ai-dial-ui-kit`.

## When to Use

- User shares a `figma.com` URL
- User says "implement this design" or "build this screen"
- User asks to match a Figma component or layout

## Workflow

### Step 1 — Fetch the design

Call `get_design_context` with the `fileKey` and `nodeId` extracted from the URL.

URL parsing rules:

- `figma.com/design/:fileKey/...?node-id=:nodeId` → replace `-` with `:` in nodeId
- `figma.com/board/:fileKey/...` → FigJam file, use `get_figjam` instead

If the design context includes **Code Connect** snippets, prefer those — they map directly to codebase components.

**Responsive variants.** Before writing code, look for separate mobile and desktop frames and follow "Figma alignment" in the `responsive-design` skill: fetch both, reconcile the divergences, and ask before deriving a missing mobile version.

### Step 2 — Map to project components

Before writing any new code, check whether ui-kit or existing project components cover the need:

| Design need                    | Check first                          |
| ------------------------------ | ------------------------------------ |
| Buttons, inputs, modals, icons | `@epam/ai-dial-ui-kit`               |
| Generic icons                  | `@tabler/icons-react`                |
| Layout, spacing                | Tailwind CSS classes                 |
| Project-specific patterns      | `libs/` and `apps/` in this monorepo |

Look up kit components only through the `@epam/ai-dial-ui-kit` MCP tools (`searchEntity`, `getEntityDetails`) and use 2.0 components over legacy `Dial*` (`.claude/rules/all-tsx.md`). Grep the monorepo for project components before building from scratch:

```
Grep("ComponentName", path="libs/")
```

### Step 3 — Implement

- Write TypeScript + JSX; no plain JS
- Use `async`/`await` with `try`/`catch`/`finally` for frontend async flows; avoid Promise chains with `.then()`/`.catch()`
- Use Tailwind for layout and spacing; no inline styles except dynamic computed values
- Do not copy raw hex colors or font sizes from Figma. In `apps/*` map a color to a theme token; in `libs/*` every color is a `*Colors` field read as `var(--<prefix>-x, fallback)` in the component's `.module.scss` (`lib-theming` skill). Typography is a kit `dial-*-text` class — look it up with `getEntityDetails("typography")`; in `libs/*` it is the default of a `*ClassName` prop
- Every user-visible string goes through i18n: `t()` in the app, a `*Labels` prop with an English default in a lib (`i18n-strings` skill)
- Match the naming conventions of surrounding files; the path-scoped `.claude/rules/*.md` (TypeScript, TSX, event-handler naming, a11y, RTL) apply as usual
- Keep components small and focused — split at logical boundaries, not at line count
- Under `libs/*`, keep the component host-agnostic (`AGENTS.md` "Library isolation"): app behavior arrives through props, callbacks and resolved values

### Step 4 — Verify

After implementation:

1. Run `npm exec nx lint <project>` — fix any lint errors before reporting done
2. If the component has logic, add a unit test in the same lib
3. If the dev server is running, open the component in the browser and compare with the Figma screenshot at the widths the `responsive-design` skill's Verification section lists

## Constraints

- Never use absolute positioning unless the Figma design explicitly requires it and no flex/grid alternative exists
- Do not add new dependencies without asking — check if the need is already met
- Pixel-perfect fidelity matters less than semantic correctness and accessibility
- If the design is ambiguous or missing states (hover, disabled, error), flag them explicitly rather than guessing
