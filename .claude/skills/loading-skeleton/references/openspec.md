# A new feature in an OpenSpec change

What each artifact must say about loading — proposal, design, delta spec and
tasks — is set by the skeleton rules in `openspec/config.yaml` (`rules:`), which
`openspec instructions` hands to `opsx:propose`. That file is the only source;
check each artifact against it before moving on.

The tasks rule asks for one `Loading skeleton: <surface>` task inside the
surface's own slice. Shape it like this (keep the line that fits the surface —
lib or app):

```md
- [ ] 2.3 Loading skeleton: <surface>. Follow the `loading-skeleton` skill.
      Lib: `isLoading` + `labels.loadingLabel` (default `'Loading <thing>'`) on
      `<Component>Props`, threaded to `<ComponentThatDrawsIt>`, filled by
      `<app container>` with `t(<Domain>I18nKeys.<Key>)` (`<namespace>.<key>`).
      App component: `t(<Domain>I18nKeys.<Key>)` directly.
      Reuse `<Composition>` / add `<Name>Skeleton`; error/empty/content only once
      `showContent`.
      Verification: `npm run test:file -- <path>/tests/<Component>.spec.tsx` —
      `expectDrawnSkeletonLifecycle` (rows and empty state) and
      `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs`.
```

Do not add the browser check of step 7 as a task — the config forbids manual
testing tasks. Do it while implementing.

**During `opsx:apply`:** when a task is a `Loading skeleton: …` task, or any
task makes a surface render fetched data, invoke the `loading-skeleton` skill
again and work through steps 3–6 for that task before marking it done.
Implement the surface and its skeleton in the same slice, so the surface never
exists without one.
