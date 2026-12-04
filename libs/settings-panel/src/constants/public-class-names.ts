/*
 * Public, host-addressable class names — part of this package's public API.
 *
 * Hosts style the settings navigation through these instead of hashed
 * CSS-module locals, DOM order, or ARIA attributes — `role="tablist"` and
 * `role="tab"` are accessibility contracts, not styling hooks. They carry no
 * declarations of their own; they exist only as stable selectors.
 *
 * Read the "Public class names" section of openspec/lib-styling-guide.md before
 * renaming one or moving it to a different element — both are breaking changes.
 */
export const SETTINGS_PANEL_CLASS = {
  /** The panel root, which carries the themed CSS variables. */
  panel: 'dial-settings-panel-panel',
  /** The vertical tab list holding the section rows. */
  tabList: 'dial-settings-panel-tab-list',
  /** Every section row, selected or not. */
  tab: 'dial-settings-panel-tab',
} as const;

/*
 * Public, host-addressable class names of `PackageSelector`: the same contract
 * as `SETTINGS_PANEL_CLASS`, with no declarations of their own.
 */
export const PACKAGE_SELECTOR_CLASS = {
  /** The radio group root holding the cards. */
  list: 'dial-settings-panel-package-list',
  /** Every package card, picked or not. */
  card: 'dial-settings-panel-package-card',
  /** The picked package card, in addition to `card`. */
  cardSelected: 'dial-settings-panel-package-card-selected',
} as const;
