/** How close a package's month spend is to its limit; picks the colour of the bar and the percent. */
export enum PackageStatus {
  /** Below the running-low threshold. */
  WithinLimits = 'within-limits',
  /** At or above the running-low threshold but below the limit. */
  RunningLow = 'running-low',
  /** At or above the limit. */
  LimitReached = 'limit-reached',
}
