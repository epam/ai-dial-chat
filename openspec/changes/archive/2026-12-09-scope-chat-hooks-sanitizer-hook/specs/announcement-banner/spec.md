## MODIFIED Requirements

### Requirement: Banner content is sanitized before rendering

The system SHALL sanitize operator-supplied HTML before rendering it as markup. This applies to both `config.announcementDescription` and the legacy `config.announcementHtml`. Sanitization SHALL be invoked by the application component — never by a presentational library component — through shared, host-agnostic DOMPurify helpers exported from `@epam/ai-dial-chat-hooks` (`libs/chat-hooks/src/conversation/announcement-message.ts`):

- The description SHALL go through `sanitizeAnnouncementHtml`, which allows only an inline subset of tags (`a`, `b`, `strong`, `em`, `br`, `span`) and attributes (`href`, `target`, `rel`). This set SHALL be kept in lockstep with `ANNOUNCEMENT_ALLOWED_TAGS` in `apps/chat-api/src/app-config/html-sanitizer.ts`, so the server never returns markup this pass silently strips. This client-side pass SHALL remain in place even though the backend also sanitizes the description, so the component is safe regardless of which backend version serves it.
- The legacy message SHALL go through `sanitizeAnnouncementMessageHtml`, which additionally allows `u` and `p` (operators author multi-paragraph legacy announcements) with the same attribute list and no `style`. The legacy message is sanitized on the client only: the backend passes it through verbatim so that `buildAnnouncementSignature` keeps producing the byte-identical value older builds stored for dismissal.

Links that the sanitized markup opens in a new tab SHALL carry `rel="noopener noreferrer"`, applied by the sanitizer rather than trusted from operator input. The `afterSanitizeAttributes` hook that applies it SHALL live on a private DOMPurify instance that `libs/chat-hooks/src/conversation/announcement-message.ts` creates on first use. The module SHALL NOT register a hook on the shared DOMPurify instance, so `sanitizeFooterHtml` and `chat-shared`'s `markdownToRichTextHtml` never inherit it. Content that sanitizes down to nothing SHALL be treated as absent: the banner SHALL render no element and reserve no vertical space for it.

`config.announcementTitle` SHALL be rendered as a text node — never via `dangerouslySetInnerHTML` — so any markup an operator puts in the title is displayed literally rather than interpreted.

#### Scenario: Safe formatting and links are preserved in the description

- **WHEN** the description is `Explore our <a href="https://dialx.ai" target="_blank" rel="noopener">AI offerings</a>. <strong>Enjoy.</strong>`
- **THEN** the rendered banner shows the text with a working link and bold emphasis intact

#### Scenario: Script and inline event handlers are stripped

- **WHEN** the description or the legacy message contains `<script>…</script>` or an element with an inline handler such as `<img src=x onerror="alert(1)">`
- **THEN** the executable content is removed and no script or handler runs

#### Scenario: javascript: URLs are neutralized

- **WHEN** the description or the legacy message contains `<a href="javascript:alert(1)">x</a>`
- **THEN** the rendered link does not carry an executable `javascript:` URL

#### Scenario: New-tab links are hardened

- **WHEN** the sanitized markup contains an anchor with `target="_blank"`
- **THEN** the rendered anchor carries `rel="noopener noreferrer"`, regardless of the `rel` the operator supplied

#### Scenario: Content that sanitizes to nothing renders no banner

- **WHEN** the only configured announcement content is markup that sanitization removes entirely (e.g. `<script>alert(1)</script>` as the legacy message)
- **THEN** no banner element is rendered and no vertical space is reserved for it

#### Scenario: Title markup is displayed literally

- **WHEN** `config.announcementTitle` is `Release <b>3.0</b>`
- **THEN** the banner displays the literal text `Release <b>3.0</b>` and renders no `<b>` element

#### Scenario: The announcement hook does not reach the shared instance

- **WHEN** `sanitizeAnnouncementHtml` and `sanitizeAnnouncementMessageHtml` have both run, and the shared `DOMPurify.sanitize` then cleans `<a href="https://x.test" target="_blank">x</a>` with `target` allowed
- **THEN** that output carries no `rel` attribute
