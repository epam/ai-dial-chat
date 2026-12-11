# Repository rules — audit checklist

Maps **AGENTS.md**, **openspec/config.yaml**, **eslint.config.mjs**, and **RTL rules** to grep heuristics in `collect-metrics.sh` and Steps 3b–3c.

Heuristics are **approximate** — every hit should be read in context before documenting. Spec files and generated code are lower priority unless counts are extreme.

**This file defines rules and greps only** — not which source files currently violate them. Violations are discovered at audit time via the metrics script.

---

## Structural complexity

| Rule                | Heuristic                              | Threshold | Typical fix                                              |
| ------------------- | -------------------------------------- | --------- | -------------------------------------------------------- |
| Long else-if chains | `\} else if \(` count per file         | ≥8        | Handler map / strategy                                   |
| Config key dispatch | `def.key ===` in conditionals          | ≥3        | Co-locate handlers with registry                         |
| Large switch        | `case ` lines per file                 | ≥10       | Discriminated union + lookup                             |
| Nested ternaries    | `\?[^?:;\n]*\?[^?:;\n]*:` on same line | ≥1 (prod) | Early return, `if/else`, helper variable, small function |

Nested ternary shape to flag:

```ts
const x = a ? b : c ? d : e;
```

Allowed exceptions (verify manually): trivial test fixtures, generated OpenAPI glue.

---

## Library isolation (AGENTS.md §Library isolation)

| Rule                     | Heuristic                                                                                                    | Expected                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| Lib imports app          | `from '.*apps/chat` or `from '@/` in `libs/**`                                                               | **0** runtime hits                    |
| Lib imports server-api   | `server-api` in `libs/**` imports                                                                            | **0**                                 |
| Lib imports i18n         | `react-i18next`, `useTranslation`, `/i18n/` in `libs/**`                                                     | **0**                                 |
| Generated client in libs | `@epam/ai-dial-chat-api-client` in hand-authored libs other than `libs/chat-hooks` (its AGENTS.md exception) | **0** runtime (specs may import DTOs) |

---

## TypeScript & imports

| Rule                               | Heuristic                          | Expected                                              |
| ---------------------------------- | ---------------------------------- | ----------------------------------------------------- |
| Relative import extensions         | `from './foo.ts'` / `.tsx` / `.js` | **0**                                                 |
| String-literal unions for statuses | `export type Foo = 'a' \| 'b'`     | Prefer string **enums** per AGENTS.md (informational) |

---

## Frontend / RTL

| Rule                        | Heuristic                                                | Notes                                                        |
| --------------------------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| Physical Tailwind direction | `\b(ml\|mr\|pl\|pr\|text-left\|text-right\|…)` in `.tsx` | Use logical `ms/me/ps/pe/text-start/end/...`                 |
| Physical positioning        | `\b(left\|right)-[0-9]` in `.tsx`                        | Exception: `left-1/2 -translate-x-1/2` centering             |
| Hardcoded user strings      | Large English literals in `map-*`, `utils/*`             | Must use i18n — grep + manual read of top utils from metrics |
| Direct `fetch` in UI        | `\bfetch\(` in `components/`, `hooks/`                   | Use `server-api` + generated client                          |

---

## Backend

| Rule                 | Heuristic                           | Expected                 |
| -------------------- | ----------------------------------- | ------------------------ |
| `extends AppService` | class inheritance                   | **0**                    |
| Express in services  | `ExpressResponse` in `*.service.ts` | **0** in domain services |
| Route sync comments  | `MUST stay in sync`                 | Document each grep hit   |
| `console.log`        | `console.log(`                      | **0** in prod            |

---

## React / NestJS conventions (manual spot-check)

Spot-check **top god modules from metrics** (not a fixed list):

- Context value wrapped in `useMemo`
- Consumer hooks throw outside provider
- Routes lazy-loaded with `Suspense`
- NestJS: thin controllers, validated DTOs, URI versioning
- Never hand-edit `libs/chat-api-client/**`

## Dead code and unused artifacts

Run both compiler/Nx signals and the dedicated Knip collector. Static-analysis output is a candidate list, not deletion authorization.

| Candidate kind                 | Signal                                                               | Expected / interpretation                                    |
| ------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| Unused locals/imports          | `npm exec -- nx run-many --target=typecheck`                         | **0** TypeScript unused diagnostics                          |
| Unused production files        | Knip production pass: `files`                                        | Manually confirm every hit                                   |
| Unused exports/types/members   | Knip production + comprehensive passes                               | Confirm public API and external consumers before classifying |
| Unused dependencies            | Knip production + comprehensive passes: `dependencies`               | Confirm config, scripts, plugins, and runtime loading        |
| Orphan Nx projects             | Zero inbound edges in `npm exec -- nx graph --print`                 | Candidate only; apps and publishable libs may be valid roots |
| Graph/configuration blind spot | Knip configuration hints, `unresolved`, generated or dynamic imports | Fix/investigate before claiming Full coverage                |

Run Knip through [scripts/collect-dead-code.sh](scripts/collect-dead-code.sh); do not invoke `--fix`. Review findings in this order because they cascade:

1. Unused production files
2. Exports, types, enum/namespace members reachable only from those files
3. Dependencies used only by the dead chain
4. Default-mode-only test, story, fixture, and tooling candidates

Manual reachability checks for every production candidate:

- direct imports and re-exports, including path aliases;
- static and variable `import()` / `require()` patterns;
- NestJS modules, controllers, providers, decorators, and reflection-based loading;
- Vite/Webpack/Nx configuration, package scripts, and generated entry points;
- package `exports` and publishable-library consumers outside the repository;
- tests, stories, fixtures, mocks, and setup files;
- generated code (exclude `chat-api-client` from actionable findings).

Classify as **Confirmed dead**, **Reachability/config gap**, **Intentional public API**, **False positive/framework-managed**, or **Needs owner confirmation**. Report coverage as **Partial** whenever a required signal fails or remains unconfigured.

---

## Tests (`.claude/rules/spec.md`)

Signals come from [scripts/collect-test-health.mjs](scripts/collect-test-health.mjs) (AST, static) — section names below are its headings. Classify each read hit as Delete / Merge / Fix / Keep / Needs owner confirmation (SKILL.md Step 3e).

| Rule                                 | Collector section                            | Expected / interpretation                                                    |
| ------------------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------- |
| No focused tests                     | Focused tests and suites                     | **0** — P0                                                                   |
| No silent skips                      | Skipped suites / tests, conditional, todo    | Each has a reason that still applies, or is fixed/deleted                    |
| Every test asserts                   | Empty tests, tests with no visible assertion | **0**; a hit may assert through an imported helper — read it                 |
| One test per behaviour               | Duplicate names, exact duplicates            | **0**; delete only with a named covering test                                |
| One test per subject after a move    | Same body, different subject or setup        | App copies of lib tests are redundant when the app module only wraps the lib |
| Repeated cases are a table           | Clone groups                                 | `it.each` / `describe.each` when ≥3 cases differ only in literals            |
| One spec file per small subject      | Spec families for one subject                | Merge below the threshold; concern splits above it are Keep                  |
| `.spec.*` suffix, `tests/` subfolder | Placement sections                           | **0** `.test.*`; chat-api co-location follows the NestJS rule                |
| Spec named after its subject         | Specs not named after a source file          | Behaviour/contract specs are fine; no first-party import needs a read        |
| Spec proportional to subject         | Largest test files                           | Spec ≫ subject → split by behaviour (Test monoliths)                         |

Unused test helpers, fixtures and mocks come from the Knip comprehensive pass (Dead code above).

---

## Documenting findings

Split into four sections in audit output docs:

1. **Structural smells** — complexity patterns
2. **Convention violations** — repo rule breaches
3. **Dead code** — confirmed findings and separately listed unverified candidates
4. **Test suite** — Delete/Merge/Fix rows with covering-test evidence, then Keep and unverified rows

Each structural/convention row: **path from this run**, rule/pattern, count, fix, priority. Each dead-code row: path/package, kind, signal/mode, classification, evidence, action, priority. Drop rows on the next audit if the finding no longer appears in current evidence.
