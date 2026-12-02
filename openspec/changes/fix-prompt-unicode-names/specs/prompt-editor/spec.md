# Spec Delta

## MODIFIED Requirements

### Requirement: Client validation mirrors the backend DTO constraints exactly

The form SHALL block submission and show inline errors for:

| Field | Rule | Source |
| --- | --- | --- |
| name | trimmed; required; more than 255 UTF-8 bytes → `TooLong`; any of `: ; , = / \ { } % & "`, a tab, NUL, control or bidi-override character, or the names `.` and `..` → `InvalidName`. Letters of any script, digits, spaces and emoji are allowed | `CreatePromptDto.name` |
| description | ≤ 2000 characters | `CreatePromptDto.description` |
| content | required, ≤ 50 000 characters | `CreatePromptDto.content` |

**Revised (see design.md D16):** the `folder name` row (`CreatePromptFolderDto.name`) applied to the editor's now-removed folder picker and is no longer part of this screen's contract; it still applies to `PromptFolderField` when a host composes it elsewhere.

Uniqueness is NOT validated client-side — it cannot be — so `409` responses always surface as inline field errors.

The content and description fields SHALL show a character counter. Per the a11y rules, the counter is announced only within the last 10 characters of the limit, not on every keystroke.

#### Scenario: A long non-Latin name shows the too-long error

- **WHEN** the user types 130 Cyrillic letters (260 UTF-8 bytes) into the name field and submits
- **THEN** the inline too-long error is shown, not the invalid-characters error, and no request is dispatched

#### Scenario: Name containing a slash is rejected before dispatch

- **WHEN** the user types `Work/summarize` into the name field and submits
- **THEN** an inline error lists the characters a name may not contain, including `/`, and no request is dispatched

#### Scenario: Name containing a backslash or percent sign is rejected before dispatch

- **WHEN** the user types `50%` or `a\b` into the name field and submits
- **THEN** the same inline error is shown and no request is dispatched

#### Scenario: A non-Latin name is accepted

- **WHEN** the user types `мой промт` into the name field and submits
- **THEN** no name error is shown and the create request is dispatched

#### Scenario: A dot-only name is rejected before dispatch

- **WHEN** the user types `.` or `..` into the name field and submits
- **THEN** the inline invalid-characters error is shown and no request is dispatched

#### Scenario: Names that other resources reserve are accepted

- **WHEN** the user types `files` or `v` into the name field and submits
- **THEN** no name error is shown and the create request is dispatched

#### Scenario: Content over the limit is rejected before dispatch

- **WHEN** the content field holds 50 001 characters and the user submits
- **THEN** an inline error naming the 50 000-character limit is shown and no request is dispatched

#### Scenario: Empty name blocks submission

- **WHEN** the name field is empty and the user submits
- **THEN** an inline required-field error is shown and no request is dispatched

#### Scenario: Character counter announcement is bounded

- **WHEN** the user types the 49 995th character of the content field
- **THEN** the remaining-characters counter is announced through an `aria-live` region
- **AND** typing the 100th character produces no announcement
