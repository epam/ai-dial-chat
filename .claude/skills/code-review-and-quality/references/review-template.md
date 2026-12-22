# Review checklist

Part of the `code-review-and-quality` skill. Use it as a literal template when writing a review; the axes and gates behind each box are in `SKILL.md`.

```markdown
## Review: [title]

### Context

- [ ] I understand intent and expected behavior
- [ ] I read related OpenSpec artifacts, or confirmed none apply

### Correctness

- [ ] Matches spec/task
- [ ] Edge and error paths
- [ ] Tests adequate and meaningful

### Readability

- [ ] Clear names and flow
- [ ] No unnecessary complexity

### Architecture

- [ ] Fits monorepo boundaries and patterns
- [ ] Hand-authored `libs/*` remain isolated from host/external integration details
- [ ] Every lib color added in the diff comes from a `*Colors` prop as `var(--<prefix>-x, fallback)` and every lib typography class from a `*ClassName` prop default (`scripts/validate-lib-theming.mjs` run, or checked by hand and reported as skipped; hits verified), and all typography added in the diff stays on the kit `dial-*-text` scale (`ui-kit-review` `scan-diff.mjs` run, or checked by hand and reported as skipped; typography hits verified)
- [ ] Every user-visible string added in the diff is translated (`i18n-strings` scanner run, or checked by hand and reported as skipped; hits verified)
- [ ] Every surface added or changed in the diff that renders server data has its loading skeleton (`ui-kit-review` loading signals run, or checked by hand and reported as skipped; hits verified)
- [ ] `libs/chat-api-client` changes, if any, are generated OpenAPI client changes
- [ ] MCP App adapter changes, if any, follow `.claude/rules/mcp-apps-adapters.md` (kind-specific code stays in its adapter, conformance suite passes, `docs/mcp-apps.md` row updated)
- [ ] Coupling and abstraction level appropriate
- [ ] API/generated-client/OpenSpec contract rules followed when relevant
- [ ] Relative TypeScript source imports are extensionless
- [ ] Named finite TypeScript value sets use string enums where the project convention applies

### Security

- [ ] No secrets; boundaries validated; auth as needed
- [ ] New deps justified

### Performance

- [ ] No obvious N+1 / unbounded work / UI hot-path issues

### Responsive parity

- [ ] Uses project's named breakpoint prefixes; mobile-first authoring
- [ ] JS branches go through `useIsMobile`, not `window.innerWidth`
- [ ] Touch targets, hover-only affordances, and 360px overflow checked
- [ ] Verification names the breakpoints exercised

### Documentation accuracy

- [ ] `npm run validate:docs` green
- [ ] Public API changes (`libs/*/src/index.ts`, prop renames, new required props) reflected in the lib README in this diff
- [ ] README examples name only existing symbols, include required props, and import from the owning package
- [ ] Prose describes current behavior, not intended behavior
- [ ] `docs/architecture.md` updated for structural changes; `apps/chat-api/README.md` + `.env.template` for env vars
- [ ] No links left pointing at a deleted or renamed doc

### Verification

- [ ] Relevant Nx targets (or CI) green
- [ ] OpenAPI/generated-client checks run when API contracts changed
- [ ] `npm run validate:docs` run when READMEs, `docs/**`, or a lib's public API changed
- [ ] Manual / visual check noted if UI

### Verdict

- [ ] Approve | [ ] Request changes (list blocking items)
```
