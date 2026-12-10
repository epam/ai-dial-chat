import {
  type DeploymentCreationFormValidationOptions,
  type DeploymentCreationFormValues,
  type UseMetadataFormResult,
  useMetadataForm,
  withStoredVersionRule,
} from '@epam/ai-dial-builder-form';
import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { useCallback, useMemo, useState } from 'react';
import { deploymentToMetadata } from '../../utils/application-editor';
import { useEditedApplication } from './useEditedApplication';

interface Params {
  /** The edited application's id; empty in create mode. */
  appId: string;
  isEditMode: boolean;
  /** The kind's create-mode Metadata, and the defaults a loaded deployment is merged into. */
  defaultMetadata: DeploymentCreationFormValues;
  /** The kind's Metadata pattern checks. */
  metadataValidation: DeploymentCreationFormValidationOptions;
}

/** The Metadata form of an application editor and the deployment it was seeded from. */
export interface ApplicationMetadataForm {
  metadata: UseMetadataFormResult;
  /** The edited deployment; `undefined` in create mode or until it is resolved. */
  deployment: DeploymentItemDto | undefined;
  /** Whether the edited deployment is still being resolved. */
  isResolving: boolean;
  /** Whether a metadata-first create switched this session into edit mode. */
  wasCreatedThisSession: boolean;
  /** Marks that a metadata-first create switched this session into edit mode; stable. */
  markCreatedThisSession: () => void;
}

/**
 * Owns the Metadata form of `ApplicationFormEditor` and the deployment it is
 * seeded from. In edit mode the form reseeds once, when the edited
 * deployment resolves; after a metadata-first create switched the session to
 * edit mode in place (`markCreatedThisSession`), it never reseeds again, so
 * the deployments-list refetch cannot overwrite what the user keeps typing.
 */
export const useApplicationMetadataForm = ({
  appId,
  isEditMode,
  defaultMetadata,
  metadataValidation,
}: Params): ApplicationMetadataForm => {
  /*
   * True once a metadata-first create has switched this session into edit
   * mode in place. `switchToCreatedApp`'s deployments-list refetch is
   * fire-and-forget and does not gate the form as busy, so the user can keep
   * typing while it is in flight; dropping the deployment from the reseed key
   * from that point on (below) means the resolved deployment, whenever it arrives,
   * never overwrites those in-progress edits. A fresh mount (e.g. a reload)
   * always starts `false`, so edit mode entered that way still reseeds once
   * from the resolved deployment as usual.
   */
  const [wasCreatedThisSession, setWasCreatedThisSession] = useState(false);
  /*
   * Counts `defaultMetadata` identities. The same mount gets new defaults only
   * when a pending schema list resolves the provisional kind, before anything
   * could be edited, and the form re-seeds with them.
   */
  const [defaultsSeed, setDefaultsSeed] = useState({ defaultMetadata, key: 0 });
  if (defaultsSeed.defaultMetadata !== defaultMetadata) {
    setDefaultsSeed({ defaultMetadata, key: defaultsSeed.key + 1 });
  }
  const { deployment, isResolving } = useEditedApplication(appId);
  const metadataInitialValues = useMemo(
    () =>
      deployment
        ? deploymentToMetadata(deployment, defaultMetadata)
        : defaultMetadata,
    [deployment, defaultMetadata],
  );
  const metadataValidationOptions = useMemo(
    () => withStoredVersionRule(metadataValidation, isEditMode),
    [metadataValidation, isEditMode],
  );
  const metadata = useMetadataForm({
    initialValues: metadataInitialValues,
    validationOptions: metadataValidationOptions,
    reseedKey: `${defaultsSeed.key}:${wasCreatedThisSession ? '' : (deployment?.id ?? '')}`,
  });
  const markCreatedThisSession = useCallback(
    () => setWasCreatedThisSession(true),
    [],
  );

  return {
    metadata,
    deployment,
    isResolving,
    wasCreatedThisSession,
    markCreatedThisSession,
  };
};
