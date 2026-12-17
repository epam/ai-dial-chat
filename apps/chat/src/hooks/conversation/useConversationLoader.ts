import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import {
  type ConversationDataSource,
  type ConversationListSync,
  getConversationPath,
  getLastDeploymentId,
  isAwaitingGenerationResume,
  type UseConversationStreamResult,
  ClientGenerationStatus,
  type GenerationRegistry,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  getApiErrorDetails,
  isConversationNotFoundError,
} from '@epam/ai-dial-chat-hooks/utils';
import {
  generateUUID,
  MessageRole,
  type Conversation,
  type Message,
} from '@epam/ai-dial-chat-shared';
import type { TFunction } from 'i18next';
import {
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import type { NavigateFunction } from 'react-router';
import { ChatI18nKeys } from '../../constants/translation-keys';
import type { DeploymentsContextType } from '../../context/DeploymentsContext';
import type { NotificationContextType } from '../../context/NotificationContext';
import { CompletionMode } from '../../server-api/chat-stream.api';
import { resolveCustomViewer } from '../../utils/custom-viewer';

interface Params {
  conversationId: string | undefined;
  /** Router `state.conversation`: the snapshot of a conversation this page just created. */
  prefetchedConversation: Conversation | null;
  /** Deployment selected in the composer that created this conversation. */
  prefetchedDeploymentId?: string;
  /** The orchestrator model selected in the composer that created this conversation. */
  prefetchedOrchestratorModelId?: string;
  pathname: string;
  search: string;
  navigate: NavigateFunction;
  t: TFunction;
  showErrorNotification: NotificationContextType['showErrorNotification'];
  getConversation: ConversationDataSource['getConversation'];
  getExitRoute: ConversationDataSource['getExitRoute'];
  notFoundMessageKey: ConversationDataSource['notFoundMessageKey'];
  updateConversationTitle: ConversationListSync['updateTitle'];
  removeConversationFromList: ConversationListSync['remove'];
  restoreSelectedItemId: DeploymentsContextType['restoreSelectedItemId'];
  deployments: DeploymentsContextType['items'];
  schemas: DeploymentsContextType['schemas'];
  startStream: UseConversationStreamResult['startStream'];
  resumeIfAwaitingGeneration: UseConversationStreamResult['resumeIfAwaitingGeneration'];
  restoreBufferedGeneration: UseConversationStreamResult['restoreBufferedGeneration'];
  getGeneration: GenerationRegistry['getGeneration'];
  /** The load-time tool restore `useCustomFieldsToolSync` returns. */
  restoreToolsForLoadedConversation: (
    id: string,
    messages: Message[],
    deploymentId: string | null,
  ) => void;
  /** The load-time orchestrator model restore `useOrchestratorModelSync` returns. */
  restoreOrchestratorModelForLoadedConversation: (
    id: string,
    messages: Message[],
    deploymentId?: string,
    orchestratorModelId?: string,
  ) => void;
  setConversation: Dispatch<SetStateAction<Conversation | null>>;
  setIsFetching: Dispatch<SetStateAction<boolean>>;
  setLoadedConversationId: Dispatch<SetStateAction<string | undefined>>;
  conversationRef: MutableRefObject<Conversation | null>;
}

/**
 * Loads the conversation `ConversationPage` shows whenever `conversationId`
 * changes, and only then: the load reads its many dependencies through a ref,
 * so a new `startStream` identity after a client-channel reconnect does not
 * fetch it again. A superseded load is aborted and ignored, a conversation
 * still awaiting its reply is continued once, and the router state of a
 * just-created conversation is cleared so a reload fetches it from the server.
 */
export const useConversationLoader = ({
  conversationId,
  prefetchedConversation,
  prefetchedDeploymentId,
  prefetchedOrchestratorModelId,
  pathname,
  search,
  navigate,
  t,
  showErrorNotification,
  getConversation: apiGetConversation,
  getExitRoute,
  notFoundMessageKey,
  updateConversationTitle,
  removeConversationFromList,
  restoreSelectedItemId,
  deployments,
  schemas,
  startStream,
  resumeIfAwaitingGeneration,
  restoreBufferedGeneration,
  getGeneration,
  restoreToolsForLoadedConversation,
  restoreOrchestratorModelForLoadedConversation,
  setConversation,
  setIsFetching,
  setLoadedConversationId,
  conversationRef,
}: Params): void => {
  /* Read by `loadConversation` without making it depend on the catalog. */
  const viewerLookupRef = useRef({ deployments, schemas });
  useEffect(() => {
    viewerLookupRef.current = { deployments, schemas };
  }, [deployments, schemas]);
  const notificationShownForRef = useRef<string | null>(null);
  /*
   * Conversation paths whose auto-stream has already been kicked off. Guards
   * against React 18 StrictMode double-mounting (and any other re-run of
   * loadConversation) firing two concurrent generations, which the backend
   * rejects with 409 and surfaces as a spurious "Something went wrong" error.
   */
  const autoStartedPathsRef = useRef<Set<string>>(new Set());

  const loadConversation = useCallback(
    async (
      id: string,
      initialData: Conversation | null | undefined,
      signal: AbortSignal,
    ) => {
      if (!initialData) {
        setIsFetching(true);
      }
      try {
        const loadedConversation: Conversation =
          initialData ??
          ((await apiGetConversation(id, signal)) as Conversation);
        /*
         * The user opened another conversation while this one was loading.
         * Applying it now would show it under the other conversation's route,
         * and the follow-up model/status writes would save it over that one.
         */
        if (signal.aborted) return;
        const result = restoreBufferedGeneration(id, loadedConversation);
        if (result.name) {
          updateConversationTitle(id, result.name);
        }

        /*
         * Restore the last selected agent from the conversation's change history
         * so the deployment selector reflects what was active, not the default.
         */
        const lastDeploymentId = getLastDeploymentId(result.messages);
        const modelToSelect =
          prefetchedDeploymentId ??
          lastDeploymentId ??
          result.assistantModelId ??
          result.model.id;
        /*
         * restoreSelectedItemId normalises a short reference (e.g.
         * `toggle_button_2`) to the catalog id (`applications/<bucket>/...`).
         */
        const selectedDeploymentId = modelToSelect
          ? restoreSelectedItemId(modelToSelect)
          : null;
        /*
         * A Custom Viewer drives its own conversation, so the chat must never
         * auto-start or resume a generation for it — the viewer app may not
         * even expose a completion endpoint.
         */
        const { deployments: knownDeployments, schemas: knownSchemas } =
          viewerLookupRef.current;
        const isViewerConversation = !!resolveCustomViewer(
          findDeploymentByIdOrReference(
            knownDeployments,
            result.assistantModelId || result.model.id,
          ),
          knownSchemas,
        );
        if (isViewerConversation) {
          setConversation(result);
          conversationRef.current = result;
          /* This branch returns before the end of the load, so it must count the chat as loaded too. */
          setLoadedConversationId(id);
          return;
        }

        restoreToolsForLoadedConversation(
          id,
          result.messages,
          selectedDeploymentId,
        );
        restoreOrchestratorModelForLoadedConversation(
          id,
          result.messages,
          selectedDeploymentId ?? undefined,
          prefetchedOrchestratorModelId,
        );

        const lastMsg = result.messages[result.messages.length - 1];

        if (lastMsg?.role === MessageRole.User) {
          /*
           * The conversation still awaits an assistant reply: show the typing
           * placeholder so streamed chunks have a slot to land in.
           */
          const assistantPlaceholder: Message = {
            role: MessageRole.Assistant,
            content: '',
            timestamp: new Date().toISOString(),
          };
          const withPlaceholder = {
            ...result,
            messages: [...result.messages, assistantPlaceholder],
          };
          setConversation(withPlaceholder);
          conversationRef.current = withPlaceholder;

          /*
           * Start the generation only once per conversation. Guards against
           * React StrictMode double-mounting (and any re-run of loadConversation)
           * launching a second stream — which the backend rejects with 409.
           */
          const conversationPath = getConversationPath(id);
          const alreadyStarted =
            autoStartedPathsRef.current.has(conversationPath) ||
            getGeneration(conversationPath)?.status ===
              ClientGenerationStatus.Active;
          if (!alreadyStarted) {
            autoStartedPathsRef.current.add(conversationPath);
            startStream(
              id,
              lastMsg.content,
              withPlaceholder.messages.length - 1,
              modelToSelect,
              lastMsg.custom_content,
              generateUUID(),
              CompletionMode.ContinueLastUser,
              /*
               * A reload can land here before the backend saved this turn's
               * start state while it still generates it; its 409 then means
               * "join that generation", not "conflict".
               */
              { resumeOnConflict: true },
            );
          }
        } else {
          setConversation(result);
          conversationRef.current = result;

          /*
           * A hard refresh mid-generation loads the backend's empty
           * start-state placeholder (no incremental save exists to show
           * partial content). Watch for its resolution instead of leaving a
           * static empty bubble — see resumeIfAwaitingGeneration.
           */
          if (isAwaitingGenerationResume(result)) {
            resumeIfAwaitingGeneration(id, result);
          }
        }
        /* After any resume above, so a generating chat is already streaming when it counts as loaded. */
        setLoadedConversationId(id);
      } catch (error) {
        if (signal.aborted) return;
        if (notificationShownForRef.current !== id) {
          notificationShownForRef.current = id;
          const { traceId } = await getApiErrorDetails(error);
          if (signal.aborted) return;
          showErrorNotification({
            /* The data source's key is an opaque string, so it needs a default. */
            message: notFoundMessageKey
              ? t(notFoundMessageKey, {
                  defaultValue: t(ChatI18nKeys.ConversationNotFound),
                })
              : t(ChatI18nKeys.ConversationNotFound),
            requestId: traceId,
          });
        }
        /* Self-heal the panel: a conversation the backend no longer has (deleted
         * here, in another tab, or by emptying its messages) must not stay in the
         * list, where every later open or delete would fail the same way. */
        if (isConversationNotFoundError(error)) {
          removeConversationFromList(id);
        }
        navigate(getExitRoute());
      } finally {
        // A superseded load must not clear the loading state of its successor.
        if (!signal.aborted) {
          setIsFetching(false);
        }
      }
    },
    [
      apiGetConversation,
      getExitRoute,
      navigate,
      restoreSelectedItemId,
      restoreToolsForLoadedConversation,
      restoreOrchestratorModelForLoadedConversation,
      prefetchedDeploymentId,
      prefetchedOrchestratorModelId,
      startStream,
      resumeIfAwaitingGeneration,
      restoreBufferedGeneration,
      updateConversationTitle,
      getGeneration,
      removeConversationFromList,
      notFoundMessageKey,
      showErrorNotification,
      t,
      /* The page's `useState` setters and `useRef`: stable, so they never recreate the loader. */
      setConversation,
      setIsFetching,
      setLoadedConversationId,
      conversationRef,
    ],
  );

  /*
   * `loadConversation` is recreated whenever `startStream` is (which itself
   * changes identity on every client-channel connect/idle-disconnect cycle —
   * see client-channel-idle-disconnect) — read the latest version through a
   * ref so the mount-load effect below only re-runs for a real `conversationId`
   * change, not for unrelated churn in one of loadConversation's many deps.
   */
  const loadConversationRef = useRef(loadConversation);
  useEffect(() => {
    loadConversationRef.current = loadConversation;
  });

  useEffect(() => {
    if (!conversationId) {
      setIsFetching(false);
      return;
    }
    const controller = new AbortController();
    void loadConversationRef.current(
      conversationId,
      prefetchedConversation,
      controller.signal,
    );
    return () => controller.abort();
    /*
     * prefetchedConversation intentionally omitted: it is router state captured at mount,
     * re-running when it changes would re-initialize an already-loaded conversation.
     */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  const clearedPrefetchIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!conversationId || !prefetchedConversation) return;
    if (clearedPrefetchIdRef.current === conversationId) return;
    clearedPrefetchIdRef.current = conversationId;
    /*
     * history.state survives a hard refresh, so leaving the just-created
     * user-only snapshot in it would make every reload re-run the auto-start
     * stream instead of fetching the up-to-date conversation from the server.
     */
    navigate(`${pathname}${search}`, { replace: true, state: null });
  }, [conversationId, prefetchedConversation, navigate, pathname, search]);
};
