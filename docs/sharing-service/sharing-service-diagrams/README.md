# Sharing Service Diagrams

These diagrams belong to the design of sharing as a separate DIAL application,
`dial-sharing`: [English](../sharing-service-design.md), [Russian](../sharing-service-design.ru.md).
All of them describe the proposal. The current Core model is drawn in the
[sharing graph diagrams](../../sharing-graph/sharing-graph-diagrams/README.md) (01 and 02).

As in the [auth diagrams](../../auth/auth-diagrams/README.md), each `.mmd` file is
the editable Mermaid source and the SVG next to it is what the documents embed.
Diagram labels are in English for both languages.

| Mermaid source                                 | SVG                            | Contents                                                                      |
| ---------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------- |
| [01-architecture.mmd](./01-architecture.mmd)   | [View](./01-architecture.svg)  | Components and channels: clients, the Core hook, the service, PostgreSQL      |
| [02-access-check.mmd](./02-access-check.mmd)   | [View](./02-access-check.svg)  | A read of a foreign resource: Core's shared step asks the service via a cache |
| [03-data-model.mmd](./03-data-model.mmd)       | [View](./03-data-model.svg)    | Tables of the service                                                         |
| [04-create-accept.mmd](./04-create-accept.mmd) | [View](./04-create-accept.svg) | Creating and accepting a share through the application route                  |
| [05-lifecycle.mmd](./05-lifecycle.mmd)         | [View](./05-lifecycle.svg)     | Core lifecycle events: dependency edges on a write, grant rewrite on a move   |
| [06-migration.mmd](./06-migration.mmd)         | [View](./06-migration.svg)     | `sharing.provider` states from Core documents to the service, with rollback   |
| [07-plan.mmd](./07-plan.mmd)                   | [View](./07-plan.svg)          | Rough plan in weeks for the service, Core and Chat                            |

## Regenerate

Run from the repository root with Mermaid CLI 11.17.0:

```sh
for source in docs/sharing-service/sharing-service-diagrams/*.mmd; do
  npx -y @mermaid-js/mermaid-cli@11.17.0 \
    -i "$source" -o "${source%.mmd}.svg" -b transparent -w 1600
done
```

Layout settings live in each file's front matter. Diagram 01 uses `layout: elk`,
which Mermaid CLI 11.17.0 bundles. In sequence diagrams a `;` ends a statement,
so do not use it inside message or note text.

The CLI uses Puppeteer and needs a working headless Chrome. To use an existing
browser, set `PUPPETEER_EXECUTABLE_PATH` to its executable. Keep every edited
`.mmd` and its regenerated SVG together.
