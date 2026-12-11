import { describe, expect, it } from 'vitest';
import {
  PublishCalloutKind,
  PublishDerivationInput,
} from '../../models/publish';
import { derivePublishState } from '../publish-state';

const baseInput: PublishDerivationInput = {
  hasSelectedFolder: true,
  hasExistingPublicationInFolder: false,
  hasWriteAccess: true,
  isSubmitting: false,
  hasSubmitError: false,
};

describe('derivePublishState', () => {
  it('shows the info callout and an enabled submit button for a fresh folder', () => {
    expect(derivePublishState(baseInput)).toEqual({
      calloutKind: PublishCalloutKind.Info,
      isSubmitDisabled: false,
      isSubmitLoading: false,
    });
  });

  it('shows the blocked callout and disables submit even before a folder is selected', () => {
    expect(
      derivePublishState({
        ...baseInput,
        hasSelectedFolder: false,
        isBlocked: true,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.Blocked,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    });
  });

  it('keeps submit disabled when blocked, whatever the folder state is', () => {
    expect(
      derivePublishState({
        ...baseInput,
        isBlocked: true,
        hasExistingPublicationInFolder: true,
        hasSubmitError: true,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.Blocked,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    });
  });

  it('shows the loading state while a request is in flight even when blocked', () => {
    expect(
      derivePublishState({ ...baseInput, isBlocked: true, isSubmitting: true }),
    ).toEqual({
      calloutKind: PublishCalloutKind.None,
      isSubmitDisabled: true,
      isSubmitLoading: true,
    });
  });

  it('disables submit with no callout when no folder is selected', () => {
    expect(
      derivePublishState({ ...baseInput, hasSelectedFolder: false }),
    ).toEqual({
      calloutKind: PublishCalloutKind.None,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    });
  });

  it('shows the no-access callout and disables submit without write access', () => {
    expect(derivePublishState({ ...baseInput, hasWriteAccess: false })).toEqual(
      {
        calloutKind: PublishCalloutKind.NoAccess,
        isSubmitDisabled: true,
        isSubmitLoading: false,
      },
    );
  });

  it('hides any callout and shows the loading submit state while submitting', () => {
    expect(derivePublishState({ ...baseInput, isSubmitting: true })).toEqual({
      calloutKind: PublishCalloutKind.None,
      isSubmitDisabled: true,
      isSubmitLoading: true,
    });
  });

  it('prioritizes the in-flight state over a missing write access', () => {
    expect(
      derivePublishState({
        ...baseInput,
        hasWriteAccess: false,
        isSubmitting: true,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.None,
      isSubmitDisabled: true,
      isSubmitLoading: true,
    });
  });

  it('prioritizes missing write access over an existing version in the folder', () => {
    expect(
      derivePublishState({
        ...baseInput,
        hasWriteAccess: false,
        hasExistingPublicationInFolder: true,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.NoAccess,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    });
  });

  it('shows the submit-error callout but keeps submit enabled after a failed attempt', () => {
    expect(derivePublishState({ ...baseInput, hasSubmitError: true })).toEqual({
      calloutKind: PublishCalloutKind.SubmitError,
      isSubmitDisabled: false,
      isSubmitLoading: false,
    });
  });

  it('prioritizes a submit error over an existing version in the folder', () => {
    expect(
      derivePublishState({
        ...baseInput,
        hasSubmitError: true,
        hasExistingPublicationInFolder: true,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.SubmitError,
      isSubmitDisabled: false,
      isSubmitLoading: false,
    });
  });

  it('prioritizes missing write access over a submit error', () => {
    expect(
      derivePublishState({
        ...baseInput,
        hasWriteAccess: false,
        hasSubmitError: true,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.NoAccess,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    });
  });

  it('disables submit for an existing publication when allowReplace is false (conversations)', () => {
    expect(
      derivePublishState({
        ...baseInput,
        hasExistingPublicationInFolder: true,
        allowReplace: false,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.ReplaceWarning,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    });
  });

  it('keeps submit enabled for an existing publication when allowReplace is omitted (catalog default)', () => {
    expect(
      derivePublishState({
        ...baseInput,
        hasExistingPublicationInFolder: true,
      }),
    ).toEqual({
      calloutKind: PublishCalloutKind.ReplaceWarning,
      isSubmitDisabled: false,
      isSubmitLoading: false,
    });
  });

  describe('target taken', () => {
    it('shows the target-taken callout and disables submit', () => {
      expect(derivePublishState({ ...baseInput, isTargetTaken: true })).toEqual(
        {
          calloutKind: PublishCalloutKind.TargetTaken,
          isSubmitDisabled: true,
          isSubmitLoading: false,
        },
      );
    });

    it('disables submit without a callout while the check runs', () => {
      expect(
        derivePublishState({
          ...baseInput,
          isTargetChecking: true,
          isTargetTaken: true,
        }),
      ).toEqual({
        calloutKind: PublishCalloutKind.None,
        isSubmitDisabled: true,
        isSubmitLoading: false,
      });
    });

    it('shows the no-access callout over a taken target', () => {
      expect(
        derivePublishState({
          ...baseInput,
          hasWriteAccess: false,
          isTargetTaken: true,
        }).calloutKind,
      ).toBe(PublishCalloutKind.NoAccess);
    });

    it('shows the own-publication warning over a taken target', () => {
      expect(
        derivePublishState({
          ...baseInput,
          hasExistingPublicationInFolder: true,
          isTargetTaken: true,
        }).calloutKind,
      ).toBe(PublishCalloutKind.ReplaceWarning);
    });

    it('keeps submit disabled for a taken target even when replace is allowed', () => {
      expect(
        derivePublishState({
          ...baseInput,
          isTargetTaken: true,
          allowReplace: true,
        }).isSubmitDisabled,
      ).toBe(true);
    });
  });

  describe('rules loading', () => {
    it('disables submit and keeps the callout while the folder rules load', () => {
      expect(
        derivePublishState({ ...baseInput, isRulesLoading: true }),
      ).toEqual({
        calloutKind: PublishCalloutKind.Info,
        isSubmitDisabled: true,
        isSubmitLoading: false,
      });
    });

    it('keeps the submit-error callout while disabling the retry until the rules load', () => {
      expect(
        derivePublishState({
          ...baseInput,
          hasSubmitError: true,
          isRulesLoading: true,
        }),
      ).toEqual({
        calloutKind: PublishCalloutKind.SubmitError,
        isSubmitDisabled: true,
        isSubmitLoading: false,
      });
    });

    it('leaves the submitting state as it is', () => {
      expect(
        derivePublishState({
          ...baseInput,
          isSubmitting: true,
          isRulesLoading: true,
        }),
      ).toEqual({
        calloutKind: PublishCalloutKind.None,
        isSubmitDisabled: true,
        isSubmitLoading: true,
      });
    });
  });
});
