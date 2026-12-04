import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageKey } from '../../types/storage-key';
import {
  ONBOARDING_TOUR_RESET_EVENT,
  resetOnboardingTour,
  subscribeToOnboardingTourReset,
} from '../onboarding-tour-reset';

describe('onboarding-tour-reset', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('clears the seen hint ids', () => {
    localStorage.setItem(
      StorageKey.SeenOnboardingHints,
      JSON.stringify(['models', 'new-chat']),
    );

    resetOnboardingTour();

    expect(localStorage.getItem(StorageKey.SeenOnboardingHints)).toBe('[]');
  });

  it('notifies a subscribed listener on every reset', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToOnboardingTourReset(listener);

    resetOnboardingTour();
    resetOnboardingTour();

    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('stops notifying after unsubscribe', () => {
    const listener = vi.fn();
    subscribeToOnboardingTourReset(listener)();

    resetOnboardingTour();

    expect(listener).not.toHaveBeenCalled();
  });

  it('still notifies, and warns, when localStorage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const listener = vi.fn();
    window.addEventListener(ONBOARDING_TOUR_RESET_EVENT, listener);

    expect(() => resetOnboardingTour()).not.toThrow();
    expect(listener).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledOnce();

    window.removeEventListener(ONBOARDING_TOUR_RESET_EVENT, listener);
  });
});
