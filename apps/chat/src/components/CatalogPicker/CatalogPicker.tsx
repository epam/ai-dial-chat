import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { Suspense, lazy, memo, useCallback, useState, type FC } from 'react';
import CatalogViewSkeleton from '../CatalogView/CatalogViewSkeleton';

const CatalogView = lazy(async () => {
  const module = await import('../CatalogView/CatalogView');
  return { default: module.default };
});

interface Props {
  /** Whether the dialog holding the picker is open; the catalog mounts only while it is. */
  isOpen: boolean;
  onClose: () => void;
  /** Called with the picked item's id; omit to commit a deployment pick to `DeploymentsContext`. */
  onSelect?: (id: string) => void;
  /** The entity types the picker shows; omit for models and agents. */
  visibleTypes?: ReadonlySet<CatalogEntityType>;
}

/**
 * The selector-mode `CatalogView` of a catalog dialog, lazy-loaded behind its
 * own loading layout. The dialog is already open while the chunk loads, so
 * the fallback is the catalog's skeleton, and the catalog draws its own
 * skeleton without the show delay only when that fallback was drawn on this
 * open — with the chunk already loaded it keeps the delay.
 */
const CatalogPicker: FC<Props> = ({
  isOpen,
  onClose,
  onSelect,
  visibleTypes,
}) => {
  const [isFallbackDrawn, setIsFallbackDrawn] = useState(false);
  /* A closed dialog starts its next open afresh. */
  if (!isOpen && isFallbackDrawn) {
    setIsFallbackDrawn(false);
  }
  const handleFallbackDrawn = useCallback(() => setIsFallbackDrawn(true), []);

  return (
    <Suspense
      fallback={
        <CatalogViewSkeleton
          visibleTypes={visibleTypes}
          onDrawn={handleFallbackDrawn}
        />
      }
    >
      {isOpen && (
        <CatalogView
          isSelectorMode
          onClose={onClose}
          onSelect={onSelect}
          visibleTypes={visibleTypes}
          isFallbackSkeletonDrawn={isFallbackDrawn}
        />
      )}
    </Suspense>
  );
};

export default memo(CatalogPicker);
