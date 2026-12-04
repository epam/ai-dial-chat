# Spec Delta

## ADDED Requirements

### Requirement: Presentational package selector component

`libs/settings-panel` SHALL also export the presentational `PackageSelector` (the card group, with the `PackageCard`
it renders), its prop types (`PackageSelectorProps`, `PackageCardItem`, `PackageSelectorLabels`,
`PackageSelectorColors`, `PackageSelectorTypography`, `PackageSelectorStyles`, `PackageProgress`,
`PackageIconTint`), the `PackageStatus` enum and the `PACKAGE_SELECTOR_CLASS` public class-name map. The
requirements of the capability `settings-package-tab` ("Package cards", "Picking and saving a package" and "Package
tab accessibility, direction and layout") describe what it renders.

The component SHALL take only props: the prepared and formatted values of every card (amounts, percent, dates,
projection, tint pair, slice lines), the drafted `value` and an `onChange` callback. It SHALL NOT import
`@epam/ai-dial-chat-hooks`, the generated API client or `react-i18next`, and SHALL NOT know DIAL Core or the
budgets endpoint. Every string comes from `PackageSelectorLabels` with an English default, and every colour from
`PackageSelectorColors` as a `--sp-package-*` custom property with a `var(--…, fallback)` default.

#### Scenario: The lib knows no budgets endpoint

- **WHEN** the sources of `libs/settings-panel` are inspected
- **THEN** they import nothing from `@epam/ai-dial-chat-hooks` or `@epam/ai-dial-chat-api-client`, and `PackageSelector` reports a pick only through `onChange`
