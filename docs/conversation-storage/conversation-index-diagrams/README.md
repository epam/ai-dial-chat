# Conversation Index Diagrams

These diagrams belong to variant A, the PostgreSQL metadata index next to DIAL Core:
[English](../conversation-index-design.md), [Russian](../conversation-index-design.ru.md).
They describe a proposal. Only diagram 01 shows behaviour that exists today.

As in the [auth diagrams](../../auth/auth-diagrams/README.md), each `.mmd` file is
the editable Mermaid source and the SVG next to it is what the documents embed.
Diagram labels are in English for both languages.

| Mermaid source                                                     | SVG                                      | Contents                                                                                    |
| ------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| [01-current-listing.mmd](./01-current-listing.mmd)                 | [View](./01-current-listing.svg)         | Today's `GET /api/v1/conversations/list` and the title reads that follow it                 |
| [02-high-level-architecture.mmd](./02-high-level-architecture.mmd) | [View](./02-high-level-architecture.svg) | chat-api modules, the optional PostgreSQL index, Core as the source of truth, other writers |
| [03-write-path.mmd](./03-write-path.mmd)                           | [View](./03-write-path.svg)              | Core write first, then a guarded upsert. An index failure never fails the request           |
| [04-list-read-path.mmd](./04-list-read-path.mmd)                   | [View](./04-list-read-path.svg)          | Own items from the index, public and shared items from Core with titles from the index      |
| [05-reconcile.mmd](./05-reconcile.mmd)                             | [View](./05-reconcile.svg)               | Backfill and reconcile of one bucket under a lease, with the requesting user's token        |
| [06-stable-path.mmd](./06-stable-path.mmd)                         | [View](./06-stable-path.svg)             | Phase 4: paths without titles, and the readers that must move first                         |

## Regenerate

Run from the repository root with Mermaid CLI 11.17.0:

```sh
for source in docs/conversation-storage/conversation-index-diagrams/*.mmd; do
  npx -y @mermaid-js/mermaid-cli@11.17.0 \
    -i "$source" -o "${source%.mmd}.svg" -b transparent -w 1600
done
```

The CLI uses Puppeteer and needs a working headless Chrome. To use an existing
browser, set `PUPPETEER_EXECUTABLE_PATH` to its executable. Keep every edited
`.mmd` and its regenerated SVG together.
