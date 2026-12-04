import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CatalogI18nKeys } from '../../../constants/translation-keys';
import { CatalogCreationDecision } from '../../../types/catalog-creation';
import { useCatalogCreationBlockedMessage } from '../useCatalogCreationBlockedMessage';

const renderBlockedMessage = (decision: CatalogCreationDecision) =>
  renderHook(
    ({ current }: { current: CatalogCreationDecision }) =>
      useCatalogCreationBlockedMessage(current),
    { initialProps: { current: decision } },
  );

describe('useCatalogCreationBlockedMessage', () => {
  it.each<[CatalogCreationDecision, string | undefined]>([
    [CatalogCreationDecision.Allowed, undefined],
    [CatalogCreationDecision.Denied, CatalogI18nKeys.CreationDenied],
    [CatalogCreationDecision.Unavailable, CatalogI18nKeys.CreationUnavailable],
    [CatalogCreationDecision.Pending, CatalogI18nKeys.CreationUnavailable],
  ])('returns the message for the %s decision', (decision, expected) => {
    const { result } = renderBlockedMessage(decision);

    expect(result.current()).toBe(expected);
  });

  it('keeps one getter that reads the latest decision', () => {
    const { result, rerender } = renderBlockedMessage(
      CatalogCreationDecision.Allowed,
    );
    const getMessage = result.current;

    rerender({ current: CatalogCreationDecision.Denied });

    expect(result.current).toBe(getMessage);
    expect(getMessage()).toBe(CatalogI18nKeys.CreationDenied);
  });
});
