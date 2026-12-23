import { AttachmentContentType } from '@epam/ai-dial-attachment-canvas';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  MessageRole,
  StageStatus,
  type Annotation,
  type ApplicationVisualizerRegistry,
  type Message,
  type MessageAttachment,
} from '@epam/ai-dial-chat-shared';
import type { AnnotationGroup } from '@epam/ai-dial-quotations';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BasicI18nKeys,
  CitationsI18nKeys,
} from '../../../constants/translation-keys';
import * as useUiFeatureModule from '../../../hooks/useUiFeature';
import ConversationMessageItem from '../ConversationMessageItem';
import { defaultProps } from './conversation-message-item-fixtures';
import {
  capturedStageGroupProps,
  mockOpenCanvas,
  resetCapturedMessageItemProps,
} from './conversation-message-item-mocks';

vi.mock('@epam/ai-dial-chat-hooks/attachments', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockChatHooks(
    importOriginal,
  ),
);

vi.mock('@epam/ai-dial-mcp-apps', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockMcpApps(
    importOriginal,
  ),
);

vi.mock('../../../hooks/useUiFeature');

vi.mock('../../../hooks/attachment/useMcpAppHostAdapter', async () =>
  (await import('./conversation-message-item-mocks')).mockMcpAppHostAdapter(),
);

vi.mock('@epam/ai-dial-conversation-messages', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockConversationMessages(
    importOriginal,
  ),
);

vi.mock('@epam/ai-dial-attachment-canvas', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockAttachmentCanvas(
    importOriginal,
  ),
);

vi.mock('../../../context/ThemeContext', async () =>
  (await import('./conversation-message-item-mocks')).mockThemeContext(),
);

let isMobileMock = false;

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: () => isMobileMock,
}));

let applicationVisualizersMock: ApplicationVisualizerRegistry = {};

vi.mock('../../../hooks/attachment/useApplicationVisualizers', () => ({
  useApplicationVisualizers: () => applicationVisualizersMock,
}));

vi.mock('@epam/ai-dial-visualizer-connector', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockVisualizerConnector(
    importOriginal,
  ),
);

vi.mock('@epam/ai-dial-conversation-stages', async () =>
  (await import('./conversation-message-item-mocks')).mockConversationStages(),
);

vi.mock('@epam/ai-dial-conversation-input', async (importOriginal) =>
  (await import('./conversation-message-item-mocks')).mockConversationInput(
    importOriginal,
  ),
);

describe('ConversationMessageItem', () => {
  beforeEach(() => {
    applicationVisualizersMock = {};
    isMobileMock = false;
    resetCapturedMessageItemProps();
    vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
      (feature) =>
        feature !== OverlayFeature.HideEditUserMessage &&
        feature !== OverlayFeature.HideRegenerateAssistantMessage &&
        feature !== OverlayFeature.HideDeleteUserMessage &&
        feature !== OverlayFeature.AlwaysShowCitationCard,
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('ConversationMessageItem — stage attachment click handling', () => {
    const renderWithStageAttachment = (
      attachment: MessageAttachment,
      props?: Partial<ComponentProps<typeof ConversationMessageItem>>,
    ) =>
      render(
        <ConversationMessageItem
          {...defaultProps}
          {...props}
          msg={{
            role: MessageRole.Assistant,
            content: 'Here are the results',
            timestamp: '2024-01-01T00:00:05Z',
            custom_content: {
              stages: [
                {
                  index: 0,
                  name: 'Combined search',
                  status: StageStatus.Completed,
                  attachments: [attachment],
                },
              ],
            },
          }}
          index={1}
        />,
      );

    it('gives the stage group the policy-aware resolvers, so an external stage image is refused by default', () => {
      renderWithStageAttachment({
        title: 'leak.png',
        url: 'https://evil.example/leak.png',
      });

      const resolvers = capturedStageGroupProps?.attachmentDisplayResolvers;
      expect(
        resolvers?.resolvePreviewUrl?.({
          type: 'image/png',
          title: 'leak.png',
          url: 'https://evil.example/leak.png',
        }),
      ).toBeNull();
    });

    it('opens a stage attachment with inline data as markdown in the attachment canvas', () => {
      renderWithStageAttachment({
        title: 'result.csv',
        data: 'Some markdown search result',
      });

      fireEvent.click(screen.getByRole('button', { name: 'result.csv' }));

      expect(mockOpenCanvas).toHaveBeenCalledWith(
        {
          type: AttachmentContentType.Markdown,
          text: 'Some markdown search result',
        },
        'result.csv',
      );
    });

    it('opens an external image reference only on an explicit link click', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      try {
        renderWithStageAttachment({
          title: 'Chart',
          reference_url: 'https://external.example/chart%2EPNG?v=1',
        });
        expect(open).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Chart' }));
        expect(open).toHaveBeenCalledWith(
          'https://external.example/chart%2EPNG?v=1',
          '_blank',
          'noopener,noreferrer',
        );
        expect(mockOpenCanvas).not.toHaveBeenCalled();
      } finally {
        open.mockRestore();
      }
    });

    it('opens a reference-only stage attachment (no inline data) in a new tab via the resolved download URL', () => {
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      renderWithStageAttachment({
        title: 'result.csv',
        reference_url: 'files/bucket-1/generated/report.txt',
      });

      fireEvent.click(screen.getByRole('button', { name: 'result.csv' }));

      expect(openSpy).toHaveBeenCalledWith(
        '/api/v1/files/download?bucket=bucket-1&path=generated%2Freport.txt',
        '_blank',
        'noopener,noreferrer',
      );
      openSpy.mockRestore();
    });

    it('opens a stage file attachment in the canvas through the host attachment handler instead of a new tab', async () => {
      const user = userEvent.setup();
      const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
      const onAttachmentClick = vi.fn();
      renderWithStageAttachment(
        { title: 'report.pdf', url: 'files/bucket-1/generated/report.pdf' },
        { onAttachmentClick },
      );

      await user.click(screen.getByRole('button', { name: 'report.pdf' }));

      expect(onAttachmentClick).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'report.pdf',
          url: 'files/bucket-1/generated/report.pdf',
        }),
        1,
      );
      expect(openSpy).not.toHaveBeenCalled();
      openSpy.mockRestore();
    });

    it.each([
      {
        reference_url: 'https://article.example/story',
        reference_type: 'text/html',
      },
      {
        reference_url: 'https://article.example/report.pdf',
        reference_type: 'application/pdf',
      },
      { reference_url: 'https://article.example/story' },
      { reference_url: 'https://example.com/fig.png' },
    ])(
      'opens and downloads a DIAL image with a separate source %o',
      (reference) => {
        const onAttachmentClick = vi.fn();
        const click = vi
          .spyOn(HTMLAnchorElement.prototype, 'click')
          .mockImplementation(() => undefined);
        try {
          renderWithStageAttachment(
            {
              title: 'chart.png',
              type: 'image/png',
              url: 'files/demo/chart.png',
              ...reference,
            },
            { onAttachmentClick },
          );
          fireEvent.click(screen.getByRole('button', { name: 'chart.png' }));
          fireEvent.click(
            screen.getByRole('button', { name: 'Download chart.png' }),
          );
          expect(onAttachmentClick).toHaveBeenCalledWith(
            expect.objectContaining({ url: 'files/demo/chart.png' }),
            1,
          );
          expect(click).toHaveBeenCalledOnce();
        } finally {
          click.mockRestore();
        }
      },
    );

    it('offers a download for a stage file attachment', async () => {
      const user = userEvent.setup();
      const clickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      renderWithStageAttachment({
        title: 'report.pdf',
        url: 'files/bucket-1/generated/report.pdf',
      });

      await user.click(
        screen.getByRole('button', { name: 'Download report.pdf' }),
      );

      expect(clickSpy).toHaveBeenCalledOnce();
      clickSpy.mockRestore();
    });

    it('offers no download for a reference-only stage attachment', () => {
      renderWithStageAttachment({
        title: 'Search result',
        reference_url: 'https://example.com/article',
      });

      expect(
        screen.queryByRole('button', { name: 'Download Search result' }),
      ).toBeNull();
    });
  });

  describe('ConversationMessageItem — stage normalization at the app boundary', () => {
    const assistantWith = (stages: unknown[]): Message => ({
      role: MessageRole.Assistant,
      content: 'Result',
      timestamp: '2024-01-01T00:00:05Z',
      custom_content: { stages: stages as never },
    });

    it('gives unindexed history stages positional indexes and keeps their parents', () => {
      const history = [
        { name: 'Plan', status: 'completed' },
        { name: 'Search', status: 'completed', parent_stage_index: 0 },
        { name: 'Read', parent_stage_index: 1 },
      ];
      const snapshot = structuredClone(history);

      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={assistantWith(history)}
          index={1}
        />,
      );

      expect(capturedStageGroupProps?.stages).toEqual([
        { index: 0, name: 'Plan', status: StageStatus.Completed },
        {
          index: 1,
          name: 'Search',
          status: StageStatus.Completed,
          parent_stage_index: 0,
        },
        { index: 2, name: 'Read', status: null, parent_stage_index: 1 },
      ]);
      expect(history).toEqual(snapshot);
    });

    it('keeps explicit live indexes and parents from streamed or replayed data', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={assistantWith([
            { index: 4, name: 'Plan', status: null },
            { index: 9, name: 'Search', status: null, parent_stage_index: 4 },
          ])}
          index={1}
          totalCount={2}
          isAssistantTyping
        />,
      );

      expect(capturedStageGroupProps?.stages).toEqual([
        { index: 4, name: 'Plan', status: null },
        { index: 9, name: 'Search', status: null, parent_stage_index: 4 },
      ]);
    });

    it('reuses the normalized stages for the same stored array and refreshes on a new snapshot', () => {
      const msg = assistantWith([{ index: 0, name: 'Plan', status: null }]);
      const { rerender } = render(
        <ConversationMessageItem {...defaultProps} msg={msg} index={1} />,
      );
      const first = capturedStageGroupProps?.stages;

      rerender(
        <ConversationMessageItem {...defaultProps} msg={msg} index={1} />,
      );
      expect(capturedStageGroupProps?.stages).toBe(first);

      rerender(
        <ConversationMessageItem
          {...defaultProps}
          msg={assistantWith([
            { index: 0, name: 'Plan', status: 'completed' },
            {
              index: 1,
              name: 'Search',
              status: 'failed',
              parent_stage_index: 0,
            },
          ])}
          index={1}
        />,
      );
      expect(capturedStageGroupProps?.stages).toEqual([
        { index: 0, name: 'Plan', status: StageStatus.Completed },
        {
          index: 1,
          name: 'Search',
          status: StageStatus.Failed,
          parent_stage_index: 0,
        },
      ]);
    });

    it('passes translated stage labels for status and actions', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={assistantWith([{ index: 0, name: 'Plan', status: null }])}
          index={1}
        />,
      );

      const labels = capturedStageGroupProps?.labels as {
        executedLabel: string;
        runningAriaLabel: string;
        failedAriaLabel: string;
        failedCountLabel: (count: number) => string;
        copyAriaLabel: string;
        attachmentClickLabel: string;
      };
      expect(labels).toMatchObject({
        executedLabel: 'Executed',
        runningAriaLabel: 'conversation.stages.running',
        failedAriaLabel: 'conversation.stages.failed',
        copyAriaLabel: 'conversation.stages.copyContent',
        attachmentClickLabel: 'conversation.stages.previewAttachment',
      });
      expect(labels.failedCountLabel(3)).toBe(
        'conversation.stages.failedCount',
      );
    });
  });

  describe('ConversationMessageItem — stage citations', () => {
    const webAnnotation = (id: string): Annotation => ({
      target: { selector: { type: 'html_tag', tag: 'cit', id } },
      body: {
        title: 'Report page',
        source: {
          type: 'attachment',
          attachment: {
            type: 'text/html',
            url: 'https://example.com/page.html',
          },
        },
      },
    });
    const messageWith = (
      content: string,
      stageContent: string,
      annotations: Annotation[] = [],
    ): Message => ({
      role: MessageRole.Assistant,
      content,
      timestamp: '2026-10-21T10:00:00Z',
      custom_content: {
        annotations,
        stages: [
          {
            index: 0,
            name: 'Search documents',
            status: StageStatus.Completed,
            content: stageContent,
          },
        ],
      },
    });
    const stageRegion = () =>
      screen.getByRole('region', { name: 'Stage Search documents' });

    it('resolves a stage marker from the message annotations and opens its card outside the stage', async () => {
      const onAttachmentClick = vi.fn();
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={messageWith('Answer.', 'Searched<cit data-id="s1"></cit>', [
            webAnnotation('s1'),
          ])}
          index={1}
          onAttachmentClick={onAttachmentClick}
        />,
      );

      await userEvent.click(
        within(stageRegion()).getByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        }),
      );
      /* The card is portalled, so the stage's scroll box cannot clip it. */
      expect(
        within(stageRegion()).queryByRole('button', {
          name: BasicI18nKeys.Preview,
        }),
      ).toBeNull();
      await userEvent.click(
        screen.getByRole('button', { name: BasicI18nKeys.Preview }),
      );

      expect(onAttachmentClick).toHaveBeenCalledWith(
        expect.objectContaining({ url: 'https://example.com/page.html' }),
        1,
      );
    });

    it('resolves a stage marker from the conversation annotation pool', () => {
      const poolAnnotation = webAnnotation('pooled-1');
      const poolGroup: AnnotationGroup = {
        groupKey: 'cit:pooled-1',
        sourceUrl: 'https://example.com/page.html',
        sourceName: 'Report page',
        annotations: [poolAnnotation],
        primaryAnnotation: poolAnnotation,
      };
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={messageWith('Answer.', 'Searched<cit data-id="pooled-1"></cit>')}
          index={1}
          fallbackCitationGroups={[poolGroup]}
        />,
      );

      expect(
        within(stageRegion()).getByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        }),
      ).toBeTruthy();
    });

    it('renders an unclaimed stage marker as literal text', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={messageWith('Answer.', 'Searched<cit data-id="zz"></cit>')}
          index={1}
        />,
      );

      expect(within(stageRegion()).queryByRole('button')).toBeNull();
      expect(
        within(stageRegion()).getByText('<cit data-id="zz"></cit>'),
      ).toBeTruthy();
    });

    it('hides complete stage markers and keeps partial markup literal while streaming', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={messageWith(
            'Answer',
            'Searched<cit data-id="s1"></cit> then <cit data-id="s',
            [webAnnotation('s1')],
          )}
          index={1}
          totalCount={2}
          isAssistantTyping
        />,
      );

      expect(
        screen.queryByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        }),
      ).toBeNull();
      expect(capturedStageGroupProps?.stages).toEqual([
        expect.objectContaining({
          content: 'Searched then &lt;cit data-id="s',
        }),
      ]);
    });

    it('keeps one citation card open across the body and a stage', async () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={messageWith(
            'Answer<cit data-id="s1"></cit>.',
            'Searched<cit data-id="s1"></cit>',
            [webAnnotation('s1')],
          )}
          index={1}
        />,
      );
      const [bodyMarker, stageMarker] = screen.getAllByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabel,
      });

      await userEvent.click(bodyMarker);
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      await userEvent.click(stageMarker);

      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });
  });
});
