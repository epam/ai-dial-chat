import {
  PublishCalloutKind,
  PublishDerivationInput,
  PublishDerivedState,
} from '../models/publish';

/* Everything but the rules lookup, which only adds a submit block on top. */
const deriveFolderState = (
  input: PublishDerivationInput,
): PublishDerivedState => {
  if (input.isSubmitting) {
    return {
      calloutKind: PublishCalloutKind.None,
      isSubmitDisabled: true,
      isSubmitLoading: true,
    };
  }

  if (input.isBlocked) {
    return {
      calloutKind: PublishCalloutKind.Blocked,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    };
  }

  if (!input.hasSelectedFolder) {
    return {
      calloutKind: PublishCalloutKind.None,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    };
  }

  if (!input.hasWriteAccess) {
    return {
      calloutKind: PublishCalloutKind.NoAccess,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    };
  }

  if (input.isTargetChecking) {
    return {
      calloutKind: PublishCalloutKind.None,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    };
  }

  if (input.hasSubmitError) {
    return {
      calloutKind: PublishCalloutKind.SubmitError,
      isSubmitDisabled: false,
      isSubmitLoading: false,
    };
  }

  if (input.hasExistingPublicationInFolder) {
    return {
      calloutKind: PublishCalloutKind.ReplaceWarning,
      isSubmitDisabled: input.allowReplace === false,
      isSubmitLoading: false,
    };
  }

  if (input.isTargetTaken) {
    return {
      calloutKind: PublishCalloutKind.TargetTaken,
      isSubmitDisabled: true,
      isSubmitLoading: false,
    };
  }

  return {
    calloutKind: PublishCalloutKind.Info,
    isSubmitDisabled: false,
    isSubmitLoading: false,
  };
};

/** Derives the callout kind and submit-button state for the publish panel from the current folder context. */
export const derivePublishState = (
  input: PublishDerivationInput,
): PublishDerivedState => {
  const state = deriveFolderState(input);
  /* Publishing before the folder's rules arrive would send the previous folder's rules, or `[]`, over its own. */
  return input.isRulesLoading && !state.isSubmitDisabled
    ? { ...state, isSubmitDisabled: true }
    : state;
};
