import { useCallback, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CatalogI18nKeys } from '../../constants/translation-keys';
import { CatalogCreationDecision } from '../../types/catalog-creation';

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
  let message: string | undefined;
  if (decision === CatalogCreationDecision.Denied) {
    message = t(CatalogI18nKeys.CreationDenied);
  } else if (decision !== CatalogCreationDecision.Allowed) {
    message = t(CatalogI18nKeys.CreationUnavailable);
  }
  /* Assigned in a layout effect: committed before any user event can reach
   * the panel's Save. */
  const messageRef = useRef(message);
  useLayoutEffect(() => {
    messageRef.current = message;
  }, [message]);
  return useCallback(() => messageRef.current, []);
};
