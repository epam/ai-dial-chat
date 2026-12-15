# Retrofitting: pick the change size

This is for an existing surface. A new feature carries its skeleton in its own
change ([openspec.md](openspec.md)).

| Tier                    | When                                                                                                                                                                                                                                                                              | How                                                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A — plain PR**        | one loading source; a kit built-in or an existing repo composition fits; the lib already takes `isLoading`, or adding it plus a `loadingLabel` is the only API change; no control changes behaviour while loading                                                                 | implement directly, following steps 3–7                                                                                                           |
| **B — OpenSpec change** | several independently loaded sources, or a `Suspense` wait plus a data wait; the app needs a new loading flag (a hook change); the lib API changes beyond a label; controls are disabled/hidden while loading or need a product decision; an existing spec rule would be narrowed | `opsx:propose`, **one change per lib** (group that lib's surfaces), never one change per page and never one umbrella change for the whole rollout |

The `scheduled-tasks-loading-skeletons` change is the Tier B reference — look
for it under `openspec/changes/`, or under `openspec/changes/archive/` once it
is archived. Its `design.md` records one timing per source, internal
compositions, disabled header actions and the reveal-fade edge case.
