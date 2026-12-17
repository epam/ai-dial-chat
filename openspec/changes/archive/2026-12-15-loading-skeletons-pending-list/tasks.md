## 1. Spec

- [x] 1.1 Delta spec for `loading-skeletons`: the pending list is tracked in the spec, and the "A new skeleton is added" scenario takes the surface off that list.
  - Verification: `openspec validate loading-skeletons-pending-list --strict` and `npm run validate:specs`.
