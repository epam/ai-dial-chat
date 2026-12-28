import {
  useLatestCanvasRequest,
  useOpenAttachmentCanvas,
} from '@epam/ai-dial-attachment-canvas';
import {
  FileDndOverlay,
  isMimeTypeAllowed,
} from '@epam/ai-dial-attachment-input';
import { CelebrationDecor, useCelebration } from '@epam/ai-dial-celebrations';
import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import {
  type AttachmentValidationErrorEvent,
  useAttachmentValidation,
} from '@epam/ai-dial-chat-hooks/attachments';
import {
  type ChatSettingsValues,
  DEFAULT_CHAT_SETTINGS,
  getTimeOfDayGreeting,
  useChatSettingsFormConfig,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  isQuickAppSchema,
  getApiErrorDetails,
} from '@epam/ai-dial-chat-hooks/utils';
import { usePageFileDrag } from '@epam/ai-dial-chat-hooks/viewport-layout';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  type Attachment,
  type DeploymentItem,
  type DisplayAttachment,
  mergeClasses,
  type OrchestratorModelOption,
  type ToolMenuItem,
  useIsMobile,
} from '@epam/ai-dial-chat-shared';
import type {
  CommandMenuConfig,
  ConversationInputStyles,
  HighlightedTextRange,
  MenuOverlayConfig,
  TextInsertion,
  ToolsChipLabels,
} from '@epam/ai-dial-conversation-input';
import type { FC, ReactNode } from 'react';
import { lazy, memo, Suspense, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AttachmentsI18nKeys,
  BasicI18nKeys,
  ButtonsI18nKeys,
  ChatI18nKeys,
  ConversationI18nKeys,
  DialFileManagerI18nKeys,
  FileDndI18nKeys,
  VoiceRecordingI18nKeys,
} from '../../constants/translation-keys';
import { useAppConfig, useFeatureFlag } from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useNotification } from '../../context/NotificationContext';
import { useOptionalOverlay } from '../../context/overlay/OverlayContext';
import { useTheme } from '../../context/ThemeContext';
import { useAttachmentCanvasResolvers } from '../../hooks/attachment/useAttachmentCanvasResolvers';
import { useAttachmentLabels } from '../../hooks/attachment/useAttachmentLabels';
import { useAttachmentUpload } from '../../hooks/conversation/useAttachmentUpload';
import { useAudioTranscription } from '../../hooks/conversation/useAudioTranscription';
import { useChatSettingsFormLabels } from '../../hooks/conversation/useChatSettingsFormLabels';
import { useModelSelectorLabels } from '../../hooks/conversation/useModelSelectorLabels';
import { useDialFileManagerState } from '../../hooks/files/useDialFileManagerState';
import { useKeyboardShortcutPreference } from '../../hooks/keyboard-shortcut/useKeyboardShortcutPreference';
import { useLanguage } from '../../hooks/language/useLanguage';
import { useUserProfile } from '../../hooks/user-profile/useUserProfile';
import { useUiFeature } from '../../hooks/useUiFeature';
import { ComposerLayout } from '../../types/conversation-composer';
import { buildNetworkUploadErrorNotification } from '../../utils/attachment-network-error-notification';
import { buildAttachmentValidationNotification } from '../../utils/attachment-validation-notification';
import { resolveLocalizedText } from '../../utils/locale';
import ConversationInput from '../ConversationInputLoader/ConversationInputLoader';
import FileDeleteConfirmContent from '../FileDeleteConfirmContent/FileDeleteConfirmContent';
import FooterMessage from '../FooterMessage/FooterMessage';
import UsageLimitBanner from '../UsageLimitBanner/UsageLimitBanner';
import UsageLimitsControl from '../UsageLimitsControl/UsageLimitsControl';

const DialFileManagerModal = lazy(async () => {
  const module = await import('../DialFileManagerModal/DialFileManagerModal');
  return { default: module.default };
});

/*
 * Lazy so the markdown renderer stays out of the empty screen's own chunk —
 * `show-agent-description` is off by default.
 */
const AgentDescription = lazy(async () => {
  const module = await import('../AgentDescription/AgentDescription');
  return { default: module.default };
});

/** Local (not-yet-persisted) chat settings collected before a conversation exists. */
export type NewConversationChatSettings = Required<ChatSettingsValues>;

interface Props {
  /** Deployment list for the model selector menu. Pass a single fixed item to pin the model. */
  deployments: DeploymentItem[];
  selectedDeploymentId: string | null;
  /** Omit (or pass `undefined`) to pin the model — the selector then renders disabled via `isModelSelectorDisabled`. */
  onDeploymentChange?: (id: string) => void;
  isModelSelectorDisabled?: boolean;
  modelPickerOverlay?: (onClose: () => void) => ReactNode;
  onModelPickerOpenChange?: (open: boolean) => void;
  /** The selected deployment's orchestrator model choices, when it offers two or more. */
  orchestratorModelOptions?: OrchestratorModelOption[];
  /** The orchestrator model id currently picked for the selected deployment. */
  selectedOrchestratorModelId?: string;
  /** Backs attachment/audio-transcription validation and chat-settings feature gating. */
  selectedDeployment?: DeploymentItemDto;
  isModelSelectorLoading?: boolean;
  modelSelectorError?: unknown;
  isInputDisabled?: boolean;
  placeholder: string;
  /** Optional text shown below the composer input and above starter buttons. */
  introText?: string;
  /** Initial textarea content (e.g. populated by a starter selection). */
  message?: string;
  /** Token that forces `message` to re-apply even if its string is unchanged. */
  messageRevision?: number;
  /**
   * Text inserted at the composer's caret whenever its `revision` changes.
   * Unlike `message` it keeps whatever the user has already typed, and it is
   * undoable.
   */
  inputInsertion?: TextInsertion;
  /**
   * Called with the textarea's current value on every change (typing,
   * deleting, pasting, undo/redo), passed through to `ConversationInput` —
   * e.g. the host's skill-mention tracking reconciling live edits.
   */
  onChange?: (message: string) => void;
  /**
   * Host-injected overlay entries for the `+` menu (e.g. the Prompts
   * selector), passed through to `ConversationInput`.
   */
  menuOverlays?: MenuOverlayConfig[];
  /**
   * Ranges of `message` rendered as highlighted runs (e.g. tracked skill
   * mentions), passed through to `ConversationInput`.
   */
  activeMentions?: HighlightedTextRange[];
  /**
   * Looks up a highlighted range whose run ends exactly at the given caret
   * position, without mutating state — the whole-mention Backspace gesture,
   * passed through to `ConversationInput`.
   */
  onBackspaceAtCaret?: (
    caretPosition: number,
  ) => HighlightedTextRange | undefined;
  /**
   * Caret offset to place the cursor at once `messageRevision` next bumps and
   * `message` takes effect, passed through to `ConversationInput`.
   */
  caretPositionOverride?: number;
  /**
   * Whether the currently-mentioned skill(s) are unsupported by the current
   * deployment — folded into the input's send-disabled state, matching
   * `ConversationView`'s own fold.
   */
  isSkillUnsupported?: boolean;
  /**
   * Host-injected slash-command menu (e.g. the Skills selector), passed
   * through to `ConversationInput`.
   */
  commandMenu?: CommandMenuConfig;
  inputStyles?: ConversationInputStyles;
  /** Called on first send. Rejecting shows the standard create-conversation error notification. */
  onCreateConversation: (
    message: string,
    attachments: Attachment[],
    chatSettings: NewConversationChatSettings,
  ) => Promise<void>;
  toolsMenuItems?: ToolMenuItem[];
  onToolToggle?: (toolId: string) => void;
  toolsMenuTitle?: string;
  toolsChipLabels?: ToolsChipLabels;
  /** Rendered below the composer input (e.g. starter buttons). */
  children?: ReactNode;
  /** `Inline` drops the greeting and pins the input to the bottom. Defaults to `Welcome`. */
  layout?: ComposerLayout;
}

const NewConversationComposer: FC<Props> = ({
  deployments,
  selectedDeploymentId,
  onDeploymentChange,
  isModelSelectorDisabled = false,
  modelPickerOverlay,
  onModelPickerOpenChange,
  orchestratorModelOptions,
  selectedOrchestratorModelId,
  selectedDeployment,
  isModelSelectorLoading = false,
  modelSelectorError = null,
  isInputDisabled = false,
  placeholder,
  introText,
  message,
  messageRevision,
  inputInsertion,
  onChange,
  menuOverlays,
  activeMentions,
  onBackspaceAtCaret,
  caretPositionOverride,
  isSkillUnsupported = false,
  commandMenu,
  inputStyles,
  onCreateConversation,
  toolsMenuItems,
  onToolToggle,
  toolsMenuTitle,
  toolsChipLabels,
  children,
  layout = ComposerLayout.Welcome,
}) => {
  const { t } = useTranslation();
  const { composerLabels: attachmentLabels } = useAttachmentLabels();
  const { language } = useLanguage();
  const {
    config: { welcomeScreenDescription, maxAttachmentFileSizeBytes },
  } = useAppConfig();
  const isUsageLimitsControlEnabled = useFeatureFlag('usageLimitsControl');
  const overlay = useOptionalOverlay();
  /*
   * Exactly one usage surface is composed: the dial when the flag is on,
   * otherwise the banner above the input.
   */
  const usageDeploymentId =
    selectedDeployment?.id ?? selectedDeploymentId ?? undefined;
  const { showErrorNotification, showSuccessNotification } = useNotification();
  const { isEnabled: isCelebrationEnabled, consumeSecretPhrase } =
    useCelebration();
  const { user } = useUser();
  const bucket = user?.bucket ?? '';

  const resolvedSelectedDeployment = useMemo(
    () =>
      selectedDeployment
        ? {
            ...selectedDeployment,
            displayName: resolveLocalizedText(
              selectedDeployment.displayName,
              language,
            ),
            description: resolveLocalizedText(
              selectedDeployment.description,
              language,
            ),
          }
        : undefined,
    [selectedDeployment, language],
  );

  const isMobile = useIsMobile();
  const composerStyles: ConversationInputStyles = useMemo(
    () => ({
      ...inputStyles,
      typography: {
        /*
         * The greeting is light 36px by design; every kit `dial-display*-text`
         * step is semibold, so no scale class matches it.
         */
        welcomeClassName: 'font-light text-4xl',
        ...inputStyles?.typography,
      },
    }),
    [inputStyles],
  );

  const [isSending, setIsSending] = useState(false);
  const [attachmentsAmount, setAttachmentsAmount] = useState(0);
  const [chatSettingsValues, setChatSettingsValues] =
    useState<NewConversationChatSettings>(DEFAULT_CHAT_SETTINGS);

  const {
    isOpen: isDialFileManagerOpen,
    openModal: openDialFileManager,
    closeModal: closeDialFileManager,
    pendingAttachments: pendingDialAttachments,
    clearPendingAttachments: clearPendingDialAttachments,
    handleAttach: handleAttachDialFiles,
  } = useDialFileManagerState(bucket);

  const handleAttachmentValidationError = useCallback(
    (event: AttachmentValidationErrorEvent) =>
      showErrorNotification(buildAttachmentValidationNotification(event, t)),
    [showErrorNotification, t],
  );

  const {
    inputAttachmentTypes,
    isAttachmentsAllowed,
    validateAttachment,
    fileAccept,
  } = useAttachmentValidation({
    allowedMimeTypes: resolvedSelectedDeployment?.inputAttachmentTypes ?? [],
    maxFileSizeBytes: maxAttachmentFileSizeBytes,
    onValidationError: handleAttachmentValidationError,
  });

  /*
   * A long plain-text paste converts to a `text/plain` attachment only on
   * models whose attachment types accept one (`text/plain`, `text/*`, or an
   * all-types wildcard); an image-only model would reject the converted
   * attachment.
   */
  const isTextAttachmentsAllowed = isMimeTypeAllowed(
    'text/plain',
    inputAttachmentTypes,
  );

  const handleNetworkUploadError = useCallback(
    (filenames: string[]) => {
      const { title, message: notificationMessage } =
        buildNetworkUploadErrorNotification(filenames, t);
      showErrorNotification({
        title,
        message: notificationMessage,
      });
    },
    [showErrorNotification, t],
  );

  const { handleUploadAttachment } = useAttachmentUpload({
    bucket,
    onNetworkError: handleNetworkUploadError,
  });

  /*
   * A disabled input rejects page drops with the denied overlay (the drop is
   * still cancelled so the browser does not open the file) instead of adding
   * them to the attachment tray.
   */
  const isPageDropAllowed = isAttachmentsAllowed && !isInputDisabled;

  const { isDragging, pendingFiles, onFilesConsumed } = usePageFileDrag(
    isPageDropAllowed,
    !isDialFileManagerOpen,
  );

  const {
    isAudioMessageSupported,
    isVoiceRecordingSupported,
    handleTranscribeAudio,
  } = useAudioTranscription({
    selectedDeploymentId,
  });

  const chatSettingsLabels = useChatSettingsFormLabels();
  const chatSettings = useChatSettingsFormConfig({
    mode: 'local',
    values: chatSettingsValues,
    onValuesChange: setChatSettingsValues,
    deploymentFeatures: selectedDeployment?.features,
    isQuickApp: isQuickAppSchema({
      id: selectedDeployment?.applicationTypeSchemaId,
    }),
    labels: chatSettingsLabels,
    onSaved: () =>
      showSuccessNotification({
        message: chatSettingsLabels.savedNotification,
      }),
  });

  const modelSelectorLabels = useModelSelectorLabels({
    isLoading: isModelSelectorLoading,
    error: modelSelectorError,
    itemCount: deployments.length,
    selectedDeploymentName: resolvedSelectedDeployment?.displayName,
    orchestratorModelOptions,
    selectedOrchestratorModelId,
  });

  const { preference: sendOnEnter } = useKeyboardShortcutPreference();
  const isChatSettingsEnabled = useUiFeature(OverlayFeature.ChatSettings);
  const isEmptyChatSettingsEnabled = useUiFeature(
    OverlayFeature.EmptyChatSettings,
  );
  /*
   * `chat-settings` is the master switch for the settings entry on every screen;
   * `empty-chat-settings` narrows it to this one. Both must be on here.
   */
  const isComposerChatSettingsEnabled =
    isChatSettingsEnabled && isEmptyChatSettingsEnabled;
  const isHideEmptyChatChangeAgentEnabled = useUiFeature(
    OverlayFeature.HideEmptyChatChangeAgent,
  );
  const isDisabledSendEnabled = useUiFeature(OverlayFeature.DisabledSend);
  const isSkipFocusChatInputOnloadEnabled = useUiFeature(
    OverlayFeature.SkipFocusChatInputOnload,
  );
  const isInputFilesEnabled = useUiFeature(OverlayFeature.InputFiles);
  const isRemovableToolsEnabled = useUiFeature(OverlayFeature.RemovableTools);
  const isStartersBelowGreeting = useUiFeature(
    OverlayFeature.StartersBelowGreeting,
  );
  const isGreetingHidden = useUiFeature(OverlayFeature.HideGreeting);
  const isWelcomeIconEnabled = useUiFeature(OverlayFeature.ShowWelcomeIcon);
  const { currentThemeWelcomeIconUrl } = useTheme();
  /* A welcome icon that fails to load is hidden rather than shown broken. */
  const [failedWelcomeIconUrl, setFailedWelcomeIconUrl] = useState<string>();
  const handleWelcomeIconError = useCallback(() => {
    setFailedWelcomeIconUrl(currentThemeWelcomeIconUrl);
  }, [currentThemeWelcomeIconUrl]);
  const isWelcomeIconLoadable =
    !!currentThemeWelcomeIconUrl &&
    currentThemeWelcomeIconUrl !== failedWelcomeIconUrl;
  const isAgentDescriptionEnabled = useUiFeature(
    OverlayFeature.ShowAgentDescription,
  );
  const isInlineLayout = layout === ComposerLayout.Inline;
  const isEmbeddedLayout = layout === ComposerLayout.Embedded;
  /* Only the welcome screen greets, describes the agent and celebrates. */
  const isWelcomeLayout = layout === ComposerLayout.Welcome;
  const agentDescription =
    isAgentDescriptionEnabled && isWelcomeLayout
      ? resolvedSelectedDeployment?.description?.trim()
      : undefined;
  const { displayName } = useUserProfile();
  const firstName = displayName.split(' ')[0];
  const { resolvers, options } = useAttachmentCanvasResolvers();
  const { openAttachmentCanvas } = useOpenAttachmentCanvas(resolvers, options);
  const startCanvasRequest = useLatestCanvasRequest();

  const handleAttachmentClick = useCallback(
    (attachment: DisplayAttachment) => {
      void openAttachmentCanvas(attachment, undefined, startCanvasRequest());
    },
    [openAttachmentCanvas, startCanvasRequest],
  );

  const handleAttachmentsChange = useCallback((attachments: Attachment[]) => {
    setAttachmentsAmount(attachments.length);
  }, []);

  const handleAttachmentsLimitExceeded = useCallback(
    (count: number, limit: number) => {
      showErrorNotification({
        title: t(DialFileManagerI18nKeys.TooManyFilesSelected),
        message: t(DialFileManagerI18nKeys.TooManyFilesDescription, {
          count,
          limit,
        }),
      });
    },
    [showErrorNotification, t],
  );

  const handleMessageTooLong = useCallback(
    (_length: number, max: number) => {
      showErrorNotification({
        message: t(ConversationI18nKeys.MessageTooLong, { max }),
      });
    },
    [showErrorNotification, t],
  );

  const handleSend = useCallback(
    async (text: string, attachments: Attachment[]) => {
      if (isSending) return;
      if (!selectedDeploymentId) {
        throw new Error(t(ConversationI18nKeys.ModelUnavailableNotice));
      }
      /*
       * The active event's secret phrase celebrates instead of
       * starting a conversation. A no-op unless an event is ready, so the phrase
       * otherwise sends as an ordinary message.
       */
      if (consumeSecretPhrase(text)) return;
      setIsSending(true);
      try {
        await onCreateConversation(text, attachments, chatSettingsValues);
      } catch (err) {
        const { message: errorMessage, traceId } =
          await getApiErrorDetails(err);
        showErrorNotification({
          message: errorMessage ?? t(ChatI18nKeys.CreateConversationError),
          requestId: traceId,
        });
        throw err;
      } finally {
        setIsSending(false);
      }
    },
    [
      isSending,
      selectedDeploymentId,
      consumeSecretPhrase,
      onCreateConversation,
      chatSettingsValues,
      showErrorNotification,
      t,
    ],
  );

  /*
   * The intro text and the starters move together: with
   * `starters-below-greeting` on they sit between the greeting and the input,
   * otherwise below the input.
   */
  const startersBlock =
    introText || children != null ? (
      <>
        {introText && (
          <p className="dial-small-text mt-4 mb-4 max-w-3xl text-center text-secondary">
            {introText}
          </p>
        )}
        {children}
      </>
    ) : null;

  return (
    <div
      className={
        isEmbeddedLayout
          ? 'flex flex-col'
          : 'flex flex-1 flex-col overflow-y-auto'
      }
    >
      <FileDndOverlay
        isVisible={isDragging}
        isAttachmentsAllowed={isPageDropAllowed}
        labels={{
          title: t(
            isPageDropAllowed
              ? BasicI18nKeys.AttachFiles
              : FileDndI18nKeys.OverlayDeniedTitle,
          ),
          subtitle: t(
            isPageDropAllowed
              ? FileDndI18nKeys.OverlaySubtitle
              : FileDndI18nKeys.OverlayDeniedSubtitle,
          ),
        }}
      />
      {/* `flex-auto shrink-0` (1 0 auto) lets the region grow past the
          viewport when the welcome content is tall, so the wrapper above
          scrolls instead of `justify-center` clipping both ends. The
          symmetric `py-14` / `desktop:py-16` keeps overflowing content clear
          of the absolutely positioned header (48px on mobile and in the
          overlay, 64px on desktop) without shifting the centered layout —
          otherwise a long agent description scrolls under the logo
          ([#9036](https://github.com/epam/ai-dial-chat/issues/9036)). */}
      <div
        className={mergeClasses(
          '@container relative flex flex-auto shrink-0 flex-col items-center overflow-hidden',
          isInlineLayout && 'justify-end px-6',
          isWelcomeLayout &&
            'justify-center px-4 py-14 desktop:px-8 desktop:py-16',
        )}
        /* Embedded in a host page (a project's Chats), the composer is part of the host's own region. */
        role={isEmbeddedLayout ? undefined : 'region'}
        aria-label={
          isEmbeddedLayout ? undefined : t(ChatI18nKeys.WelcomeScreen)
        }
      >
        {isCelebrationEnabled && isWelcomeLayout && <CelebrationDecor />}
        {isWelcomeIconEnabled && isWelcomeLayout && isWelcomeIconLoadable && (
          /* `onError` is a load event, not a user interaction. */
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
          <img
            src={currentThemeWelcomeIconUrl}
            onError={handleWelcomeIconError}
            alt=""
            className="h-24 w-36 shrink-0 object-contain"
          />
        )}
        {agentDescription && (
          <Suspense fallback={null}>
            <AgentDescription content={agentDescription} />
          </Suspense>
        )}
        <ConversationInput
          /* Embedded in a host page, the host owns the gutters at every width. */
          className={isEmbeddedLayout ? 'p-0 desktop:p-0' : undefined}
          onSend={handleSend}
          onUploadAttachment={handleUploadAttachment}
          onAttachmentsChange={handleAttachmentsChange}
          message={message}
          messageRevision={messageRevision}
          textInsertion={inputInsertion}
          /*
           * `ConversationInput` renders the description only under a
           * greeting, so `hide-greeting` removes both.
           */
          welcomeText={
            isGreetingHidden || !isWelcomeLayout
              ? undefined
              : getTimeOfDayGreeting(
                  new Date().getHours(),
                  {
                    morningWithName: t(ChatI18nKeys.GreetingMorning, {
                      name: firstName,
                    }),
                    morningNoName: t(ChatI18nKeys.GreetingMorningNoName),
                    afternoonWithName: t(ChatI18nKeys.GreetingAfternoon, {
                      name: firstName,
                    }),
                    afternoonNoName: t(ChatI18nKeys.GreetingAfternoonNoName),
                    eveningWithName: t(ChatI18nKeys.GreetingEvening, {
                      name: firstName,
                    }),
                    eveningNoName: t(ChatI18nKeys.GreetingEveningNoName),
                    nightWithName: t(ChatI18nKeys.GreetingNight, {
                      name: firstName,
                    }),
                    nightNoName: t(ChatI18nKeys.GreetingNightNoName),
                  },
                  firstName || undefined,
                )
          }
          descriptionText={
            isWelcomeLayout
              ? (welcomeScreenDescription ?? undefined)
              : undefined
          }
          belowWelcomeSlot={isStartersBelowGreeting ? startersBlock : undefined}
          placeholder={placeholder}
          removeLabel={t(AttachmentsI18nKeys.RemoveLabel)}
          retryLabel={t(AttachmentsI18nKeys.RetryLabel)}
          uploadingLabel={t(AttachmentsI18nKeys.UploadingLabel)}
          imageLoadingLabel={t(AttachmentsI18nKeys.ImageLoadingLabel)}
          attachmentLabels={attachmentLabels}
          expandLabel={t(AttachmentsI18nKeys.ExpandPastedText)}
          clickLabel={t(ButtonsI18nKeys.OpenInCanvas)}
          styles={composerStyles}
          deployments={
            isHideEmptyChatChangeAgentEnabled ? undefined : deployments
          }
          selectedDeploymentId={selectedDeployment?.id ?? selectedDeploymentId}
          onDeploymentChange={onDeploymentChange}
          isInputDisabled={isInputDisabled}
          isModelSelectorDisabled={isModelSelectorDisabled}
          isSendDisabled={
            !selectedDeploymentId || isDisabledSendEnabled || isSkillUnsupported
          }
          modelSelectorLabels={modelSelectorLabels}
          addMenuTitle={t(ButtonsI18nKeys.Add)}
          sendLabel={t(ChatI18nKeys.SendMessage)}
          sendTooltip={t(ChatI18nKeys.SendMessage)}
          stopLabel={t(ChatI18nKeys.StopStreaming)}
          isAudioMessageSupported={isAudioMessageSupported}
          isVoiceRecordingSupported={isVoiceRecordingSupported}
          onTranscribeAudio={handleTranscribeAudio}
          transcribingLabel={t(VoiceRecordingI18nKeys.Transcribing)}
          voiceErrorLabel={t(VoiceRecordingI18nKeys.Failed)}
          micLabel={t(VoiceRecordingI18nKeys.MicLabel)}
          recordVoiceLabel={t(VoiceRecordingI18nKeys.RecordVoiceLabel)}
          stopRecordingLabel={t(VoiceRecordingI18nKeys.StopRecordingLabel)}
          discardRecordingLabel={t(
            VoiceRecordingI18nKeys.DiscardRecordingLabel,
          )}
          sendOnEnter={sendOnEnter}
          chatSettings={
            isComposerChatSettingsEnabled ? chatSettings : undefined
          }
          pendingDropFiles={pendingFiles}
          onDropFilesConsumed={onFilesConsumed}
          pendingAttachments={pendingDialAttachments}
          onPendingAttachmentsConsumed={clearPendingDialAttachments}
          autoFocus={!isMobile && !isSkipFocusChatInputOnloadEnabled}
          onDialFileSystemClick={
            isAttachmentsAllowed ? openDialFileManager : undefined
          }
          dialFileSystemLabel={t(ConversationI18nKeys.AttachMenuDialFileSystem)}
          validateAttachment={
            selectedDeployment != null ? validateAttachment : undefined
          }
          isAttachmentsEnabled={
            selectedDeployment != null ? isAttachmentsAllowed : undefined
          }
          isTextAttachmentsAllowed={
            selectedDeployment != null ? isTextAttachmentsAllowed : undefined
          }
          maximumAttachmentsAmount={selectedDeployment?.maxInputAttachments}
          onAttachmentsLimitExceeded={handleAttachmentsLimitExceeded}
          hideAttachFile={!isAttachmentsAllowed || !isInputFilesEnabled}
          fileAccept={fileAccept}
          onAttachmentClick={handleAttachmentClick}
          onMessageTooLong={handleMessageTooLong}
          modelPickerOverlay={modelPickerOverlay}
          onModelPickerOpenChange={onModelPickerOpenChange}
          onChange={onChange}
          menuOverlays={menuOverlays}
          activeMentions={activeMentions}
          onBackspaceAtCaret={onBackspaceAtCaret}
          caretPositionOverride={caretPositionOverride}
          commandMenu={commandMenu}
          toolsMenuItems={toolsMenuItems}
          onToolToggle={onToolToggle}
          canRemoveTools={isRemovableToolsEnabled}
          toolsMenuTitle={toolsMenuTitle}
          toolsChipLabels={toolsChipLabels}
          isToolChipRowAllowedOnPhone={overlay != null}
          usageLimitsSlot={
            isUsageLimitsControlEnabled ? (
              <UsageLimitsControl deploymentId={usageDeploymentId} />
            ) : undefined
          }
          aboveInputSlot={
            isUsageLimitsControlEnabled ? undefined : (
              <UsageLimitBanner deploymentId={usageDeploymentId} />
            )
          }
        />
        {!isStartersBelowGreeting && startersBlock}
      </div>
      {/* The page footer (operator message, app version) belongs to a full-page chat, not a composer embedded in another page. */}
      {!isEmbeddedLayout && <FooterMessage />}
      {isDialFileManagerOpen && (
        <DialFileManagerModal
          isOpen={isDialFileManagerOpen}
          onClose={closeDialFileManager}
          onAttach={handleAttachDialFiles}
          bucket={bucket}
          allowedTypes={inputAttachmentTypes}
          maxSelectableFileSize={maxAttachmentFileSizeBytes}
          maximumAttachmentsAmount={selectedDeployment?.maxInputAttachments}
          existingAttachmentsAmount={attachmentsAmount}
          canAttachFolders={selectedDeployment?.features?.folderAttachments}
          title={t(BasicI18nKeys.AttachFiles)}
          attachLabel={t(DialFileManagerI18nKeys.Attach)}
          emptyTitle={t(DialFileManagerI18nKeys.Empty)}
          emptyDescription=""
          errorMessage={t(DialFileManagerI18nKeys.Error)}
          retryLabel={t(ButtonsI18nKeys.Retry)}
          hiddenFilesLabel={t(DialFileManagerI18nKeys.HiddenFiles)}
          showHiddenFilesLabel={t(DialFileManagerI18nKeys.ShowHiddenFiles)}
          hideHiddenFilesLabel={t(DialFileManagerI18nKeys.HideHiddenFiles)}
          getSelectionLabel={(count) =>
            t(DialFileManagerI18nKeys.ItemsSelected, { count })
          }
          uploadFilesLabel={t(DialFileManagerI18nKeys.Upload)}
          newFolderLabel={t(DialFileManagerI18nKeys.NewFolder)}
          downloadLabel={t(ButtonsI18nKeys.Download)}
          deleteLabel={t(ButtonsI18nKeys.Delete)}
          deletingLabel={t(BasicI18nKeys.DeletingStatus)}
          deleteConfirmBody={(names) => (
            <FileDeleteConfirmContent names={names} />
          )}
          deleteConfirmLabel={t(ButtonsI18nKeys.Delete)}
          deleteCancelLabel={t(ButtonsI18nKeys.Cancel)}
        />
      )}
    </div>
  );
};

export default memo(NewConversationComposer);
