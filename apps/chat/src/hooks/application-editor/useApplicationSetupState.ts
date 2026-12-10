import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useNotification } from '../../context/NotificationContext';
import type {
  ApplicationEditorFormDefinition,
  ApplicationSetupErrors,
  ApplicationSetupValues,
} from '../../models/application-editor';
import { ROUTES } from '../../types/routes';
import { areSetupValuesEqual } from '../../utils/application-editor';

/** Setup-field errors as the editor handles them once a kind's own type is erased. */
export type SetupErrors = ApplicationSetupErrors<Record<string, unknown>>;

interface Params {
  definition: ApplicationEditorFormDefinition<ApplicationSetupValues>;
  /** The edited application's id; empty in create mode. */
  appId: string;
  isEditMode: boolean;
  /** The edited deployment, handed to `loadSetup` as it is when the load starts. */
  deployment: DeploymentItemDto | undefined;
  /**
   * Whether `definition` is provisional: the schema list that decides the
   * route's kind is still loading. `loadSetup` waits until it is `false`.
   * Defaults to `false`.
   */
  isKindPending?: boolean;
}

/** The Setup values of an application editor, their errors and their unsaved-changes state. */
export interface ApplicationSetupState {
  setup: ApplicationSetupValues;
  setupErrors: SetupErrors;
  /** Validates `setup` for a submit: shows every field error, or clears them all and returns `true`. */
  validateSetupForSubmit: () => boolean;
  /** Whether the edited application's setup is still loading. */
  isLoadingSetup: boolean;
  /** Whether the Setup can be saved right now; the Setup's `onReadyChange` sets it. */
  isSetupReady: boolean;
  setIsSetupReady: Dispatch<SetStateAction<boolean>>;
  /** Whether the Setup shows a loaded embedded editor; the Setup's `onEmbeddedEditorLoadedChange` sets it. */
  isEmbeddedEditorLoaded: boolean;
  setIsEmbeddedEditorLoaded: Dispatch<SetStateAction<boolean>>;
  /** The Setup's `onDirtyChange`, for unsaved edits it tracks outside `setup`. */
  setIsSetupEditorDirty: Dispatch<SetStateAction<boolean>>;
  /** Whether `setup` differs from its baseline. */
  isSetupDirty: boolean;
  /** Whether the Setup reports unsaved edits outside `setup`. */
  isSetupEditorDirty: boolean;
  /** Makes the current Setup values the baseline, so they count as saved; stable. */
  rebaselineSetup: () => void;
  /** Merges a patch into `setup` and clears the patched fields' errors; stable. */
  handleSetupChange: (patch: Partial<ApplicationSetupValues>) => void;
  /** Merges a patch into both `setup` and its baseline. */
  handleSetupInitialize: (patch: Partial<ApplicationSetupValues>) => void;
  /** Re-validates one Setup field against the latest values. */
  handleSetupFieldBlur: (field: string) => void;
}

/**
 * Owns the Setup values of `ApplicationFormEditor`: the values and their
 * baseline for the unsaved-changes guard, the field errors, the readiness
 * flags the Setup reports, and the one-shot `loadSetup` of an edited
 * application. The load runs once per edited id and never again when the
 * deployments list updates, so it cannot overwrite in-progress edits; while
 * the kind is pending it does not start. A new `definition` on the same
 * mount — the kind a pending schema list resolved to — re-seeds every value
 * below for it. A latest-values ref lets a blur in the same event cycle as a
 * change validate the new value. It is the only writer of the Setup errors:
 * blur and submit validation both live here.
 */
export const useApplicationSetupState = ({
  definition,
  appId,
  isEditMode,
  deployment,
  isKindPending = false,
}: Params): ApplicationSetupState => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { showErrorNotification } = useNotification();
  const [setup, setSetup] = useState<ApplicationSetupValues>(
    definition.defaultSetup,
  );
  /*
   * The Setup values the editor was opened with — defaults, the loaded setup,
   * or what the Setup applied while initialising itself — against which
   * unsaved changes are measured.
   */
  const [setupBaseline, setSetupBaseline] = useState<ApplicationSetupValues>(
    definition.defaultSetup,
  );
  // Latest setup values, so a blur in the same event cycle as a change validates the new value.
  const latestSetupRef = useRef(setup);
  const [setupErrors, setSetupErrors] = useState<SetupErrors>({});
  const [isLoadingSetup, setIsLoadingSetup] = useState(
    isEditMode && Boolean(definition.loadSetup),
  );
  const [isSetupReady, setIsSetupReady] = useState(true);
  const [isEmbeddedEditorLoaded, setIsEmbeddedEditorLoaded] = useState(false);
  /* Unsaved edits a Setup tracks outside `setup`: the Quick App iframe's. */
  const [isSetupEditorDirty, setIsSetupEditorDirty] = useState(false);

  /*
   * The definition the state above was seeded for. `ApplicationEditorPage`
   * hands the same mount a new one only when a pending schema list resolves
   * the provisional kind; the form is still a skeleton then, so nothing has
   * been edited, and every value is re-seeded in this render. The ref is
   * reset here too, so a Setup mounting in the same commit merges into it.
   */
  const [seededDefinition, setSeededDefinition] = useState(definition);
  if (seededDefinition !== definition) {
    setSeededDefinition(definition);
    /*
     * Reset in this render, not in an effect: a Setup mounting in the same
     * commit merges into the ref from its own effect, which runs before any
     * effect of this hook and would be overwritten by a deferred reset.
     */
    // eslint-disable-next-line react-hooks/refs
    latestSetupRef.current = definition.defaultSetup;
    setSetup(definition.defaultSetup);
    setSetupBaseline(definition.defaultSetup);
    setSetupErrors({});
    setIsLoadingSetup(isEditMode && Boolean(definition.loadSetup));
    setIsSetupReady(true);
    setIsEmbeddedEditorLoaded(false);
    setIsSetupEditorDirty(false);
  }

  // Read once by the load below, which must not re-run when the deployment list updates.
  const deploymentRef = useRef(deployment);
  useLayoutEffect(() => {
    deploymentRef.current = deployment;
  });

  useEffect(() => {
    const { loadSetup } = definition;
    if (isKindPending || !appId || !loadSetup) return;
    let cancelled = false;

    const load = async () => {
      try {
        const loaded = await loadSetup(appId, deploymentRef.current);
        if (!cancelled) {
          latestSetupRef.current = loaded;
          setSetup(loaded);
          setSetupBaseline(loaded);
        }
      } catch {
        if (!cancelled) {
          showErrorNotification({
            message: t(definition.messageKeys.loadFailed),
          });
          navigate(ROUTES.Catalog, { replace: true });
        }
      } finally {
        if (!cancelled) setIsLoadingSetup(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
    // one-shot load per edited id — re-fetching on other changes would overwrite in-progress edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId, definition, isKindPending]);

  const handleSetupChange = useCallback(
    (patch: Partial<ApplicationSetupValues>) => {
      const nextSetup = { ...latestSetupRef.current, ...patch };
      latestSetupRef.current = nextSetup;
      setSetup(nextSetup);
      setSetupErrors((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(patch)) delete next[key];
        return next;
      });
    },
    [],
  );

  const handleSetupInitialize = useCallback(
    (patch: Partial<ApplicationSetupValues>) => {
      handleSetupChange(patch);
      setSetupBaseline((prev) => ({ ...prev, ...patch }));
    },
    [handleSetupChange],
  );

  const isSetupDirty = useMemo(
    () => !areSetupValuesEqual(setup, setupBaseline),
    [setup, setupBaseline],
  );

  const handleSetupFieldBlur = useCallback(
    (field: string) => {
      const fieldError = (
        definition.validateSetup(latestSetupRef.current, t) as SetupErrors
      )[field];
      setSetupErrors((prev) => {
        const next = { ...prev };
        if (fieldError) next[field] = fieldError;
        else delete next[field];
        return next;
      });
    },
    [definition, t],
  );

  /* Validates the rendered `setup`, as the submit always did, not the latest-values ref. */
  const validateSetupForSubmit = useCallback(() => {
    const errors = definition.validateSetup(setup, t) as SetupErrors;
    if (Object.values(errors).some(Boolean)) {
      setSetupErrors(errors);
      return false;
    }
    setSetupErrors({});
    return true;
  }, [definition, setup, t]);

  const rebaselineSetup = useCallback(
    () => setSetupBaseline(latestSetupRef.current),
    [],
  );

  return {
    setup,
    setupErrors,
    validateSetupForSubmit,
    isLoadingSetup,
    isSetupReady,
    setIsSetupReady,
    isEmbeddedEditorLoaded,
    setIsEmbeddedEditorLoaded,
    setIsSetupEditorDirty,
    isSetupDirty,
    isSetupEditorDirty,
    rebaselineSetup,
    handleSetupChange,
    handleSetupInitialize,
    handleSetupFieldBlur,
  };
};
