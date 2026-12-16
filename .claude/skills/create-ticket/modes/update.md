# Create ticket — update an existing issue (Mode C)

Read this when Step 0 in `SKILL.md` picks Mode C.

Add details to an issue that already exists. Default action is to **edit the body in place**; appending a comment is offered as an option.

## C1 — Resolve the target issue

- If args include `#<number>` or an issue URL → use it.
- Otherwise list candidates and let the user pick:

  ```bash
  gh issue list --search "<keywords from the request>" --limit 10 --json number,title,url
  ```

## C2 — Fetch current state

```bash
gh issue view <number> --json number,title,body,labels,assignees,url,state
```

Show the user the current title, labels, assignee, and body.

## C3 — Gather the new details

Collect what to add from the discussion, or follow `modes/from-spec.md` (B1–B3) if the update should come from an openspec change. Determine which of these change: body content, labels, title, assignee, priority.

## C4 — Preview the before → after

Show the current vs. proposed body/labels/title so the user sees exactly what changes. Use **AskUserQuestion**:

> "Apply this update?"

Options:

- **Edit body** (default) — merge the new details into the issue body and update labels/title as needed
- **Add comment** — keep the body, append the new details as a comment
- **Cancel** — make no change

## C5 — Apply

- Edit body / fields:

  ```bash
  gh issue edit <number> \
    --body "<merged body>" \
    --add-label "<label>" \
    --title "<new title if changed>"
  ```

- Or add a comment:

  ```bash
  gh issue comment <number> --body "<new details>"
  ```

Use `--add-label` / `--remove-label` for label changes; only pass `--title`/`--body` when they change. After applying, display the issue URL. Then stop — the rest of the create pipeline in `SKILL.md` (Steps 1–8) does not apply to updates.
