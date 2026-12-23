import type { DisplayAttachment } from '@epam/ai-dial-chat-shared';
import type {
  MessageActionsProps,
  MessageBubble,
} from '@epam/ai-dial-conversation-messages';
import { Fragment, type ComponentProps, type ReactNode } from 'react';
import { vi } from 'vitest';

/*
 * Shared `vi.mock` factories for the `ConversationMessageItem.*.spec.tsx`
 * files. Each spec keeps its own `vi.mock` line per path and delegates the
 * factory body here:
 *
 *   vi.mock('@epam/ai-dial-chat-hooks/attachments', async (importOriginal) =>
 *     (await import('./conversation-message-item-mocks')).mockChatHooks(
 *       importOriginal,
 *     ),
 *   );
 *
 * The spies and captured props are module-level singletons, so a spec that
 * imports them reads the same values the factories write. This module imports
 * only `react`, `vitest` and types: it never statically imports a module that
 * the specs mock, nor `ConversationMessageItem`.
 *
 * The `@epam/ai-dial-chat-shared` (`useIsMobile`) and `useApplicationVisualizers`
 * mocks stay inline in every spec, because the tests assign the `let` state
 * those factories read.
 */

type ImportOriginal = <T>() => Promise<T>;

/*
 * Explicit return type for factories that spread `importOriginal()`: the
 * inferred type is the whole mocked module, which declaration emit
 * (`tsc --build`, `emitDeclarationOnly`) cannot name.
 */
type ModuleMock = Promise<Record<string, unknown>>;

export const mockHandleAttachmentClick = vi.fn();
export const mockOpenCanvas = vi.fn();

const DEFAULT_THEME_STATE = {
  currentTheme: 'dark',
  colorScheme: 'dark',
  isLoading: false,
};

/* What the mocked `useTheme` returns; reset by `resetCapturedMessageItemProps`. */
export const mockThemeState = { ...DEFAULT_THEME_STATE };

export let capturedActions: MessageActionsProps | undefined;
export let capturedLabels:
  ComponentProps<typeof MessageBubble>['labels'] | undefined;
export let capturedCodeBlockTheme: ComponentProps<
  typeof MessageBubble
>['codeBlockTheme'];
export let capturedStageGroupProps:
  | {
      stages: unknown[];
      labels?: Record<string, unknown>;
      attachmentDisplayResolvers?: {
        resolvePreviewUrl?: (dto: {
          type?: string;
          title: string;
          url?: string;
        }) => string | null | undefined;
      };
    }
  | undefined;

export const resetCapturedMessageItemProps = (): void => {
  capturedActions = undefined;
  capturedLabels = undefined;
  capturedCodeBlockTheme = undefined;
  capturedStageGroupProps = undefined;
  Object.assign(mockThemeState, DEFAULT_THEME_STATE);
};

/*
 * The real connector mounts an iframe and subscribes to window messages; the
 * handshake never settles in jsdom, so the inline frame would sit in its
 * loading state. Only the surface around it is under test here.
 */
export const visualizerSubscriptions = new Map<
  string,
  (payload: unknown) => void
>();

export const mockChatHooks = async (
  importOriginal: ImportOriginal,
): ModuleMock => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/attachments')
    >();
  return {
    ...actual,
    useAttachmentAction: () => ({
      handleAttachmentClick: mockHandleAttachmentClick,
    }),
  };
};

export const mockMcpApps = async (
  importOriginal: ImportOriginal,
): ModuleMock => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-mcp-apps')>();
  return {
    ...actual,
    findMcpAppForMessage: vi.fn(actual.findMcpAppForMessage),
  };
};

export const mockMcpAppHostAdapter = () => ({
  useMcpAppHostAdapter: () => ({
    apiClient: {},
    theme: 'dark',
    locale: 'en',
  }),
});

export const mockConversationMessages = async (
  importOriginal: ImportOriginal,
): ModuleMock => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-conversation-messages')
    >();
  return {
    ...actual,
    MessageBubble: (props: ComponentProps<typeof actual.MessageBubble>) => {
      capturedActions = props.actions;
      capturedLabels = props.labels;
      capturedCodeBlockTheme = props.codeBlockTheme;
      return <actual.MessageBubble {...props} />;
    },
  };
};

export const mockAttachmentCanvas = async (
  importOriginal: ImportOriginal,
): ModuleMock => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-attachment-canvas')>();
  return {
    ...actual,
    useAttachmentCanvas: () => ({
      openCanvas: mockOpenCanvas,
      closeCanvas: vi.fn(),
    }),
  };
};

export const mockThemeContext = () => ({
  useTheme: () => mockThemeState,
});

export const mockVisualizerConnector = async (
  importOriginal: ImportOriginal,
): ModuleMock => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-visualizer-connector')
  >()),
  VisualizerConnector: vi.fn().mockImplementation(function (root: HTMLElement) {
    root.appendChild(document.createElement('iframe'));
    return {
      ready: () => new Promise(() => undefined),
      send: vi.fn(),
      destroy: vi.fn(),
      subscribe: (eventType: string, callback: (payload: unknown) => void) => {
        visualizerSubscriptions.set(eventType, callback);
        return vi.fn();
      },
    };
  }),
});

/*
 * `AttachmentType` and `RequestStatus` are read through a dynamic import
 * inside the factory: a static import of `@epam/ai-dial-chat-shared` here
 * would load a module the specs mock while this module is being built.
 */
export const mockConversationStages = async () => {
  const { AttachmentType, RequestStatus } =
    await import('@epam/ai-dial-chat-shared');
  return {
    StagesPanel: () => null,
    CollapsedGroup: ({
      stages,
      labels,
      onAttachmentClick,
      onAttachmentDownload,
      isAttachmentDownloadable,
      attachmentDisplayResolvers,
      renderCitation,
    }: {
      labels?: Record<string, unknown>;
      renderCitation?: (
        dataId: string | undefined,
        children: ReactNode,
      ) => ReactNode;
      stages: {
        name?: string;
        content?: string;
        attachments?: {
          title: string;
          data?: string;
          url?: string;
          reference_url?: string;
        }[];
      }[];
      onAttachmentClick?: (attachment: DisplayAttachment) => void;
      onAttachmentDownload?: (attachment: DisplayAttachment) => void;
      isAttachmentDownloadable?: (attachment: DisplayAttachment) => boolean;
      attachmentDisplayResolvers?: NonNullable<
        typeof capturedStageGroupProps
      >['attachmentDisplayResolvers'];
    }) => {
      capturedStageGroupProps = {
        stages,
        labels,
        attachmentDisplayResolvers,
      };
      return (
        <>
          {/* Stands in for the stage markdown: each supported cit element goes
              through the host's renderCitation, everything else stays text. */}
          {stages.map((stage, stageIndex) =>
            stage.content == null ? null : (
              <section key={stageIndex} aria-label={`Stage ${stage.name}`}>
                <p>
                  {stage.content
                    .split(/(<cit data-id="[^"]+"><\/cit>)/)
                    .map((part, partIndex) => {
                      const dataId = /^<cit data-id="([^"]+)"><\/cit>$/.exec(
                        part,
                      )?.[1];
                      return (
                        <span key={partIndex}>
                          {dataId != null && renderCitation
                            ? renderCitation(dataId, undefined)
                            : part}
                        </span>
                      );
                    })}
                </p>
              </section>
            ),
          )}
          {stages
            .flatMap((stage) => stage.attachments ?? [])
            .map((dto) => {
              const attachment: DisplayAttachment = {
                id: dto.title,
                type: AttachmentType.File,
                status: RequestStatus.Idle,
                contentType: '',
                name: dto.title,
                data: dto.data,
                url: dto.url,
                referenceUrl: dto.reference_url,
              };
              return (
                <Fragment key={dto.title}>
                  <button
                    type="button"
                    onClick={() => onAttachmentClick?.(attachment)}
                  >
                    {dto.title}
                  </button>
                  {onAttachmentDownload &&
                    isAttachmentDownloadable?.(attachment) !== false && (
                      <button
                        type="button"
                        onClick={() => onAttachmentDownload(attachment)}
                      >
                        {`Download ${dto.title}`}
                      </button>
                    )}
                </Fragment>
              );
            })}
        </>
      );
    },
  };
};

export const mockConversationInput = async (
  importOriginal: ImportOriginal,
): ModuleMock => {
  const actual = await importOriginal();
  return {
    ...(actual as object),
    EditMessageInput: () => {
      // Always suspend so the Suspense fallback MessageBubble is rendered
      throw new Promise((_resolve) => undefined);
    },
  };
};
