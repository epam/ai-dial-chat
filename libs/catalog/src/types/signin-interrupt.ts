/** How a sign-in interrupt request was resolved. */
export enum SigninInterruptResolution {
  /** The login succeeded. */
  Connected = 'connected',
  /** The request was declined. */
  Skipped = 'skipped',
}
