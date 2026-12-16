/** Display mode for the browse section. */
export enum CatalogViewMode {
  Grid = 'grid',
  Cards = 'cards',
}

/** Whether the list view's table is mounted, and if so whether it is only prepared (hidden) or shown. */
export enum ListMountState {
  Unmounted = 'unmounted',
  Prepared = 'prepared',
  Shown = 'shown',
}
