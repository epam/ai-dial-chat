# Label Reference

Always use the exact label names below — they are the labels that exist in
`epam/ai-dial-chat` (`gh label list`). `gh issue create` fails on a label the
repository does not have, so never invent one. When uncertain whether a label
applies, ask — never guess (see Guardrails in `SKILL.md`).

| Label             | Applied When                                                     |
| ----------------- | ---------------------------------------------------------------- |
| `bug`             | Type = Bug                                                       |
| `enhancement`     | Type = Feature                                                   |
| `P1 – Critical`   | User selects Critical priority (Step 4)                          |
| `P2 – High`       | User selects High priority                                       |
| `P3 – Medium`     | User selects Medium priority                                     |
| `P4 – Low`        | User selects Low priority                                        |
| `Design Required` | Auto or asked — see Step 5                                       |
| `security-review` | The issue has a security impact that needs analysis — see Step 5 |

The priority labels contain an en dash (`–`), not a hyphen.

Some details have no label in this repository and go into the issue body
instead: a bug's **severity** (`types/bug.md`) and an **infrastructure** change
(the Infra Task body in `types/task.md`). A Task carries no type label.
