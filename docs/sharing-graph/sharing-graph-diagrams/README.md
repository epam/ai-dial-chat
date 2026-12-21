# Sharing Graph Diagrams

These diagrams belong to the design of sharing as an access graph in DIAL Core:
[English](../sharing-graph-design.md), [Russian](../sharing-graph-design.ru.md).
Diagrams 01 and 02 show behaviour that exists today in Core. The others describe the proposal.

As in the [auth diagrams](../../auth/auth-diagrams/README.md), each `.mmd` file is
the editable Mermaid source and the SVG next to it is what the documents embed.
Diagram labels are in English for both languages.

| Mermaid source                                                   | SVG                                     | Contents                                                                                |
| ---------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------- |
| [01-current-model.mmd](./01-current-model.mmd)                   | [View](./01-current-model.svg)          | Today's per-bucket documents and which operations write and read them                   |
| [02-access-chain.mmd](./02-access-chain.mmd)                     | [View](./02-access-chain.svg)           | `AccessService` rule chain. Only the shared step moves onto the graph                   |
| [03-graph-model.mmd](./03-graph-model.mmd)                       | [View](./03-graph-model.svg)            | Subjects, grants with provenance, an invitation, implied folder edges, dependency edges |
| [04-accept.mmd](./04-accept.mmd)                                 | [View](./04-accept.svg)                 | Accepting an invitation in one transaction, with expiry and limit checks                |
| [05-check.mmd](./05-check.mmd)                                   | [View](./05-check.svg)                  | Checking a foreign resource: grants on the URL and its ancestors, then dependency edges |
| [06-dependency-maintenance.mmd](./06-dependency-maintenance.mmd) | [View](./06-dependency-maintenance.svg) | Deriving dependency edges from the stored body on write, and on a folder share          |
| [07-migration.mmd](./07-migration.mmd)                           | [View](./07-migration.svg)              | `sharing.store` states from documents to the graph, with rollback                       |
| [08-roadmap.mmd](./08-roadmap.mmd)                               | [View](./08-roadmap.svg)                | How the graph relates to the conversation storage variants                              |

## Regenerate

Run from the repository root with Mermaid CLI 11.17.0:

```sh
for source in docs/sharing-graph/sharing-graph-diagrams/*.mmd; do
  npx -y @mermaid-js/mermaid-cli@11.17.0 \
    -i "$source" -o "${source%.mmd}.svg" -b transparent -w 1600
done
```

Layout settings live in each file's front matter. Diagrams 01 and 03 use
`layout: elk`, which Mermaid CLI 11.17.0 bundles; the flowcharts set
`flowchart.wrappingWidth: 400` so node text does not wrap mid-phrase.

The CLI uses Puppeteer and needs a working headless Chrome. To use an existing
browser, set `PUPPETEER_EXECUTABLE_PATH` to its executable. Keep every edited
`.mmd` and its regenerated SVG together.
