/**
 * A right an application may hold on a user's resources, as the consent API
 * exposes it to Chat. DIAL Core spells these `READ`/`WRITE` in its OpenAPI
 * schema (`ResourceAccessType`); `consent.mapper.ts` translates both ways.
 * `SHARE` is left out: the star never gives the right to share.
 */
export enum ResourceAccess {
  Read = 'read',
  Write = 'write',
}
