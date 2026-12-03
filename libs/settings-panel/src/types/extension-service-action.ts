/** Trailing action an Extensions service row offers. */
export enum ExtensionServiceActionKind {
  /** No action: the row is hidden, access is limited, or no login is possible. */
  None = 'none',
  /** The service is disconnected and a login is possible. */
  LogIn = 'log-in',
  /** The service is connected. */
  LogOut = 'log-out',
}
