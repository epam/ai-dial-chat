# Core v2 Diagrams

These diagrams belong to the [Core v2 sketch](../core-v2-design.md), which
compares two ways to move users' resources in DIAL Core to PostgreSQL:
proposal A keeps one Java service and adds a store per resource type;
proposal B splits Core into a Java gateway and a TypeScript workspace service
on Bun. The sharing module of proposal B's phase 1 is drawn in the
[sharing service diagrams](../../sharing-service/sharing-service-diagrams/README.md).

Each `.mmd` file is the editable Mermaid source of the SVG next to it. The
document embeds 06 and 01; the [full version](../core-v2-design.full.md) embeds
all seven.

| Mermaid source                               | SVG                           | Proposal | Contents                                                                               |
| -------------------------------------------- | ----------------------------- | -------- | -------------------------------------------------------------------------------------- |
| [06-in-core.mmd](./06-in-core.mmd)           | [View](./06-in-core.svg)      | A        | Target: Core with a store per resource type, the PostgreSQL store and the legacy store |
| [07-in-core-plan.mmd](./07-in-core-plan.mmd) | [View](./07-in-core-plan.svg) | A        | Rough plan for two Core engineers and one month of Chat work, from a nominal start     |
| [01-target.mmd](./01-target.mmd)             | [View](./01-target.svg)       | B        | Target: clients, the gateway, the workspace service, their stores and contracts        |
| [02-transition.mmd](./02-transition.mmd)     | [View](./02-transition.svg)   | B        | During the migration: the route switch with its modes, and the temporary contracts     |
| [03-request-flow.mmd](./03-request-flow.mmd) | [View](./03-request-flow.svg) | B        | A shared conversation read, then a model request with a shared attachment              |
| [04-phases.mmd](./04-phases.mmd)             | [View](./04-phases.svg)       | B        | Phases and the gate that ends each one                                                 |
| [05-plan.mmd](./05-plan.mmd)                 | [View](./05-plan.svg)         | B        | Rough plan for the workspace, Core and Chat teams, from a nominal start                |

## Regenerate

Run from the repository root with Mermaid CLI 11.17.0:

```sh
for source in docs/core-v2/core-v2-diagrams/*.mmd; do
  npx -y @mermaid-js/mermaid-cli@11.17.0 \
    -i "$source" -o "${source%.mmd}.svg" -b transparent -w 1600
done
```

Layout settings live in each file's front matter. Diagrams 01, 02 and 06 use
`layout: elk`, which Mermaid CLI 11.17.0 bundles. In sequence diagrams a `;`
ends a statement, so do not use it inside message or note text. The plans'
start date is nominal and their axes show months from it.

The CLI uses Puppeteer and needs a working headless Chrome. To use an existing
browser, set `PUPPETEER_EXECUTABLE_PATH` to its executable. Keep every edited
`.mmd` and its regenerated SVG together.
