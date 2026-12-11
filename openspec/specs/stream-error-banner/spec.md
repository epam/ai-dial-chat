# stream-error-banner Specification

## Purpose

The friendly error banner on a failed assistant message: localized fallback text in place of raw transport errors, the inline "Try again" action, and its accessibility and RTL contract.

## Requirements

### Requirement: A failed assistant message shows a friendly error banner
A failed assistant message SHALL show a titled, localized error banner.
`ConversationMessageItem` (`apps/chat/src/components/ConversationView/ConversationMessageItem.tsx`)
SHALL render, for any assistant message whose `streamErrorMessage` is not
`null`/`undefined`, one `ErrorMessageNotification` (from
`@epam/ai-dial-ui-kit`) below the message content with:

- `title` = `t('chat.streamErrorTitle')` — "Couldn't finish this response"
- `message` = the `streamErrorMessage` value when it is non-empty (upstream
  DIAL Core text), otherwise `t('chat.streamError')` — "Something went wrong
  while generating the response. Try again in a moment."

The banner SHALL NOT render any other text derived from the error. State is
owned by the persisted/streamed conversation message (`streamErrorMessage`,
read through the existing `useConversationStream` flow); no new context or
hook is introduced. The message's partial content, if any, SHALL remain
rendered above the banner as today.

i18n keys (`apps/chat/src/i18n/locales/en.json`, `ChatI18nKeys` in
`apps/chat/src/constants/translation-keys.ts`):

| Key | Enum member | English text |
|---|---|---|
| `chat.streamErrorTitle` (new) | `StreamErrorTitle` | Couldn't finish this response |
| `chat.streamError` (reworded) | `StreamError` | Something went wrong while generating the response. Try again in a moment. |
| `buttons.tryAgain` (new, shared) | `ButtonsI18nKeys.TryAgain` | Try again |

`chat.streamError` is also used by the stop-failure toast
(`Conversation.tsx`, `AppPreviewChat.tsx`); the reworded text is accepted
there.

#### Scenario: Empty error value shows the localized fallback
- **WHEN** an assistant message has `streamErrorMessage: ''`
- **THEN** the banner shows the title "Couldn't finish this response" and
  the message "Something went wrong while generating the response. Try
  again in a moment."

#### Scenario: Upstream error text is shown under the same title
- **WHEN** an assistant message has `streamErrorMessage: 'Rate limit exceeded'`
- **THEN** the banner shows the title "Couldn't finish this response" and
  the message "Rate limit exceeded"

#### Scenario: A successful message shows no banner
- **WHEN** an assistant message has no `streamErrorMessage`
- **THEN** no error banner and no "Try again" button are rendered

### Requirement: The error banner offers an inline "Try again" action
The banner SHALL contain a "Try again" button (label
`t(ButtonsI18nKeys.TryAgain)`) that calls the item's existing
`onRegenerateMessage(messageIndex)` prop — the same action as the
action-bar Regenerate control, with no new retry logic. The button SHALL
follow the same gating as that control:

- not rendered when `onRegenerateMessage` is absent, or when the
  `OverlayFeature.HideRegenerateAssistantMessage` UI feature is on;
- rendered but disabled while `isAssistantTyping` is `true`.

No `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES` gate applies; the only
gate is the existing overlay UI feature above. The action-bar Regenerate
control on an errored message is unchanged.

The button SHALL use the UI kit 2.0 `Button` (confirmed via the UI kit MCP
during implementation) with a text label; any icon inside it SHALL get
`aria-hidden` and `stroke={DIAL_KIT_ICON_STROKE}`.

`onRegenerateMessage` is already a stable callback from the page; the
inline handler SHALL be wrapped in `useCallback` keyed on
`onRegenerateMessage` and the message index so the memoized item is not
re-rendered by a new function identity.

#### Scenario: Clicking Try again regenerates the failed message
- **WHEN** the user activates "Try again" on the banner of the assistant
  message at index 3
- **THEN** `onRegenerateMessage` is called once with `3`

#### Scenario: Try again is hidden when regeneration is hidden
- **WHEN** `OverlayFeature.HideRegenerateAssistantMessage` is enabled, or
  `onRegenerateMessage` is not provided
- **THEN** the banner renders without a "Try again" button

#### Scenario: Try again is disabled while the assistant is typing
- **WHEN** `isAssistantTyping` is `true`
- **THEN** the "Try again" button is rendered and disabled, and activating
  it does not call `onRegenerateMessage`

### Requirement: The error banner shows the message's error recovery actions
A DIAL application MAY mark starter entries of an assistant message's
`custom_content.form_schema` with `dial:widgetOptions.isErrorAction: true`
(`StarterWidgetOptions`, `deployment-configuration` spec). The banner of a
failed message SHALL render each such entry as an outlined small button,
labelled with the entry's `title`, after "Try again" in the same wrapping
row; activating it SHALL select the starter exactly as a quick reply does.
The buttons SHALL be disabled while the assistant is typing or starter
selection is disabled. They SHALL be shown even when "Try again" is hidden.

Entries flagged `isErrorAction` SHALL NOT be rendered among the message's
quick replies, and a message without a stream error SHALL NOT show them at
all. An entry without `dial:widgetOptions`, or with `isErrorAction` absent
or `false`, SHALL stay a quick reply and SHALL NOT break rendering.

#### Scenario: An error action is drawn next to Try again
- **WHEN** a failed assistant message's schema has a starter flagged
  `isErrorAction: true`
- **THEN** its title appears as a button in the error banner and not among
  the quick replies

#### Scenario: A starter without widget options stays a quick reply
- **WHEN** a finished assistant message's schema has the entry
  `{ "const": 1, "title": "Yes" }` with no `dial:widgetOptions`
- **THEN** it is rendered as a quick reply and the conversation renders
  without an error

### Requirement: The error banner is accessible and direction-agnostic
The banner SHALL keep the UI kit's `role="alert"` live region so the error
is announced when it appears. "Try again" SHALL be a native button,
reachable with Tab and operable with Enter/Space, whose accessible name is
its visible translated label; focus SHALL NOT be moved automatically when
the banner appears. Text colors come from the UI kit's error variant tokens
(no hardcoded fallbacks).

RTL: layout between the message text and the button SHALL use logical
properties only (`gap-*`, `ms-*`/`me-*`, `text-start`), so the button sits
at the inline end in both `ltr` and `rtl`. Any refresh icon is
non-directional and SHALL NOT be mirrored.

Observability: none added in the UI; raw error detail is logged by
chat-api (backend) and handed to the host via `onStreamError` (frontend).
No cache is introduced.

#### Scenario: Try again is found by role and name
- **WHEN** a failed assistant message is rendered
- **THEN** `getByRole('button', { name: 'Try again' })` finds the control
  inside the element with `role="alert"`

#### Scenario: Keyboard activation
- **WHEN** the user focuses "Try again" with Tab and presses Enter
- **THEN** `onRegenerateMessage` is called with that message's index

### Requirement: Conversation reload failures use a separate notification and read action

The conversation view, including application preview, SHALL render a transient reload notification when `useConversationStream` reports a terminal read failure. It SHALL NOT render that failure as an assistant `streamErrorMessage`, use the generation-failure title, or offer regeneration for the read failure. Existing generation and persistence banners SHALL remain unchanged.

The app SHALL own translation and rendering using `chat.conversationReloadErrorTitle` ("Couldn't refresh this conversation"), `chat.conversationReloadError` ("Your response is still shown here. We couldn't load the latest conversation from the server."), and `chat.retryConversationReload` ("Retry loading"). The action SHALL invoke the hook's read-only retry and be disabled while it is pending or a generation is active. The notification SHALL stay visible during retry and clear on successful reconciliation. It SHALL be announced to assistive technology, be keyboard accessible, wrap at mobile widths, have a 44px minimum touch target, and inherit RTL through logical alignment. No directional icon or breakpoint-specific JS is needed. No feature flag is introduced.

#### Scenario: Reload failure is displayed below the answer

- **WHEN** the hook reports a terminal read failure
- **THEN** the answer stays visible with a localized reload notification and Retry loading action, without an added Couldn't finish this response banner

#### Scenario: Read action never regenerates

- **WHEN** the user activates Retry loading by keyboard or pointer
- **THEN** only the retry callback is invoked and the action is disabled until that read settles

#### Scenario: Supported layout directions

- **WHEN** the reload notification appears on mobile or desktop under LTR or RTL direction
- **THEN** text uses logical alignment, the action remains reachable, and the notification does not require horizontal scrolling
