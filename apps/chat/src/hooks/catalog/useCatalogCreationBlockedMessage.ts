import { useCallback, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CatalogI18nKeys } from '../../constants/translation-keys';
import { CatalogCreationDecision } from '../../types/catalog-creation';

/** A creation decision that blocks creating: anything but `Allowed`. */
export type CatalogCreationBlockedDecision = Exclude<
  CatalogCreationDecision,
  CatalogCreationDecision.Allowed
>;

/**
 * The translation key explaining why creating is blocked: the denied text
 * for `Denied`, the unavailable text for `Unavailable` and `Pending`.
 * @param decision - a decision other than `Allowed`
 */
export const getCatalogCreationBlockedMessageKey = (
  decision: CatalogCreationBlockedDecision,
): CatalogI18nKeys =>
  decision === CatalogCreationDecision.Denied
    ? CatalogI18nKeys.CreationDenied
    : CatalogI18nKeys.CreationUnavailable;

/**
 * Returns a stable getter of why creating is blocked right now: the
 * translated denied or unavailable text while `decision` is not `Allowed`,
 * otherwise `undefined`. A Save panel create adapter wrapped with
 * `withResourceCreateGuard` reads it on Save, so a permission lost while the
 * panel is open still blocks the create.
 * @param decision - the editor's current `useCatalogCreationDecision` result
 */
export const useCatalogCreationBlockedMessage = (
  decision: CatalogCreationDecision,
): (() => string | undefined) => {
  const { t } = useTranslation();
  const message =
    decision === CatalogCreationDecision.Allowed
      ? undefined
      : t(getCatalogCreationBlockedMessageKey(decision));
  /*
   * Assigned in a layout effect: committed before any user event can reach
   * the panel's Save.
   */
  const messageRef = useRef(message);
  useLayoutEffect(() => {
    messageRef.current = message;
  }, [message]);
  return useCallback(() => messageRef.current, []);
};
