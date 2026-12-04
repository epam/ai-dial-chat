# Spec Delta

## MODIFIED Requirements

### Requirement: Profile and compact trigger variants

`UserMenu` SHALL accept `triggerVariant?: UserMenuTriggerVariant`. The string enum has the members `Avatar = 'avatar'` (default), `Profile = 'profile'` and `Compact = 'compact'`.

`UserMenu` SHALL also accept an optional `caption?: string`: a host-resolved secondary line, for example the package the user picked. The lib does not know what the text means.

The `Profile` trigger SHALL render:
- the `UserAvatar`;
- `profile.displayName`, truncated with an ellipsis tooltip when it overflows;
- when `caption` is a non-empty string, the caption on a second line under the name, also truncated with an ellipsis tooltip when it overflows. Its color comes from a new `UserMenuColors.captionText` field (CSS variable with a `var(--text-secondary, …)` fallback). Its type class comes from a new `UserMenuTypography.captionClassName` field, defaulting to the kit's `dial-tiny-text`, one step below the name, as in the mockup. Both fields are listed in the lib README;
- a chevron that points up while the dropdown is open and down otherwise. It is decorative and `aria-hidden`; the open state is exposed by the trigger's `aria-expanded`.

The `Compact` and `Avatar` triggers SHALL ignore `caption`. The `Compact` trigger SHALL render the `UserAvatar` alone in a 40px pill, without the 60px square wrapper of the `Avatar` trigger.

Both SHALL keep the email tooltip and dropdown items of the `Avatar` trigger, and open the dropdown with `placement="top-start"`. `Compact` SHALL keep `aria-label={labels.trigger}`. `Profile` SHALL carry no `aria-label`. Its accessible name is the visible `profile.displayName`, then the `caption` when present, then `labels.trigger` as visually hidden text. Its avatar has an empty `alt`, so the name a voice-control user reads off the screen activates it (WCAG 2.5.3). `UserMenuTriggerVariant` SHALL be exported from `@epam/ai-dial-navigation-panel`.

**RTL:** the trigger lays out with logical properties, so the name and caption follow the avatar in reading order and align to the start edge. The chevron is vertical and is not mirrored.

#### Scenario: Expanded sidebar footer shows the user's name

- **WHEN** `UserMenu` renders with `triggerVariant={UserMenuTriggerVariant.Profile}` for a user whose display name is "Natalia Sudko"
- **THEN** the trigger shows the avatar and "Natalia Sudko", and its accessible name is "Natalia Sudko" followed by `t('auth.signedInAs', { email })`

#### Scenario: Caption under the name

- **WHEN** the `Profile` trigger renders for "Alex Doe" with `caption="Team A"`
- **THEN** "Team A" is shown under "Alex Doe", and the accessible name is "Alex Doe", "Team A", then the signed-in-as text

#### Scenario: Long caption truncates

- **WHEN** the caption does not fit the trigger width
- **THEN** it ends in an ellipsis and its full text is shown in a tooltip

#### Scenario: Empty caption renders no line

- **WHEN** `caption` is omitted or `""`
- **THEN** the trigger renders exactly as before

#### Scenario: Collapsed sidebar footer shows the avatar alone

- **WHEN** `UserMenu` renders with `triggerVariant={UserMenuTriggerVariant.Compact}`
- **THEN** the trigger shows only the avatar, its accessible name is still `t('auth.signedInAs', { email })`, and the dropdown opens at the start edge

#### Scenario: Default trigger is unchanged

- **WHEN** `UserMenu` renders without `triggerVariant`
- **THEN** it renders the avatar-only trigger with `placement="top-end"`, exactly as before
