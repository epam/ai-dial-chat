export enum SettingsTabs {
  Package = 'package',
  Preferences = 'preferences',
  Usage = 'usage',
  Extensions = 'extensions',
}

/** The surface a Settings tab list is built for: the dialog saves drafts, the page applies changes at once. */
export enum SettingsSurface {
  Dialog = 'dialog',
  Page = 'page',
}
