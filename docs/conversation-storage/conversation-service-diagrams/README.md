# Conversation Service Diagrams

These diagrams belong to variant B, the standalone conversation service on PostgreSQL:
[English](../conversation-service-design.md), [Russian](../conversation-service-design.ru.md).
They describe a proposal. Only diagram 01 shows behaviour that exists today.

As in the [auth diagrams](../../auth/auth-diagrams/README.md), each `.mmd` file is
the editable Mermaid source and the SVG next to it is what the documents embed.
Diagram labels are in English for both languages.

| Mermaid source                                                     | SVG                                      | Contents                                                                                     |
| ------------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| [01-current-core-coupling.mmd](./01-current-core-coupling.mmd)     | [View](./01-current-core-coupling.svg)   | What a conversation gets from Core's shared resource machinery, and where each part goes     |
| [02-high-level-architecture.mmd](./02-high-level-architecture.mmd) | [View](./02-high-level-architecture.svg) | Service, PostgreSQL, chat-api, Core, scheduler, Admin and the migration job                  |
| [03-identity.mmd](./03-identity.mmd)                               | [View](./03-identity.svg)                | Direct call with the user's token and identity resolved through Core; the runner alternative |
| [04-data-model.mmd](./04-data-model.mmd)                           | [View](./04-data-model.svg)              | Conversations, folders, invitations, grants, outbox and migration state                      |
| [05-sharing.mmd](./05-sharing.mmd)                                 | [View](./05-sharing.svg)                 | Service-owned grants, with a Core invitation for attachment files behind the same link       |
| [06-publication.mmd](./06-publication.mmd)                         | [View](./06-publication.svg)             | Publication through a snapshot in the author's Core bucket and an ordinary Core review       |
| [07-watch.mmd](./07-watch.mmd)                                     | [View](./07-watch.svg)                   | `LISTEN`/`NOTIFY` fan-out replacing Core's resource subscription                             |
| [08-migration.mmd](./08-migration.mmd)                             | [View](./08-migration.svg)               | Per-bucket states from legacy to Core clean-up, with rollback                                |

## Regenerate

Run from the repository root with Mermaid CLI 11.17.0:

```sh
for source in docs/conversation-storage/conversation-service-diagrams/*.mmd; do
  npx -y @mermaid-js/mermaid-cli@11.17.0 \
    -i "$source" -o "${source%.mmd}.svg" -b transparent -w 1600
done
```

The CLI uses Puppeteer and needs a working headless Chrome. To use an existing
browser, set `PUPPETEER_EXECUTABLE_PATH` to its executable. Keep every edited
`.mmd` and its regenerated SVG together.
