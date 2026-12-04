import { StorageKey } from '../types/storage-key';
import { setToLocalStorage } from './local-storage';

/**
 * Fired on `window` when the user restarts the onboarding tour. The tour is
 * lazy-loaded and lives far from the user menu, so the two talk through this
 * event instead of sharing a module that would pull the tour into the entry.
 */
export const ONBOARDING_TOUR_RESET_EVENT = 'onboarding-tour-reset';

/**
 * Forgets every seen hint and tells a mounted tour to start over. Writing the
 * storage here as well covers a tour that is not mounted right now (its chunk
 * not loaded yet): it reads the cleared list on its mount. When the storage is
 * blocked, a mounted tour still restarts, because it clears its own state too.
 */
export const resetOnboardingTour = (): void => {
  try {
    setToLocalStorage(StorageKey.SeenOnboardingHints, JSON.stringify([]));
  } catch (error) {
    console.warn('Could not clear the seen onboarding hints', error);
  }
  window.dispatchEvent(new Event(ONBOARDING_TOUR_RESET_EVENT));
};

/** Calls `listener` on every reset; returns the function that stops listening. */
export const subscribeToOnboardingTourReset = (
  listener: () => void,
): (() => void) => {
  window.addEventListener(ONBOARDING_TOUR_RESET_EVENT, listener);
  return () =>
    window.removeEventListener(ONBOARDING_TOUR_RESET_EVENT, listener);
};
