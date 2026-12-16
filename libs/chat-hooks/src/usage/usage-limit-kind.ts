/** The kind of limit the composer usage banner reports on. */
export enum UsageLimitKind {
  /** A token limit of the selected deployment. */
  Token = 'token',
  /** A cost limit of the account. */
  Cost = 'cost',
  /** A window of the picked package. */
  Package = 'package',
}
