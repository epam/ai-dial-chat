import { AttachmentContentType } from '@epam/ai-dial-attachment-canvas';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  MessageRole,
  type ApplicationVisualizerRegistry,
  type Message,
} from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BasicI18nKeys,
  CitationsI18nKeys,
} from '../../../constants/translation-keys';
import * as useUiFeatureModule from '../../../hooks/useUiFeature';
import ConversationMessageItem from '../ConversationMessageItem';
import { defaultProps } from './conversation-message-item-fixtures';
import {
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

  describe('ConversationMessageItem — inline citations', () => {
    it.each([
      ['text/html', 'https://example.com/page.html'],
      ['text/html', 'files/bucket/page.html'],
      ['application/pdf', 'https://example.com/report.pdf'],
      [
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'https://example.com/report.docx',
      ],
    ])('opens a supported citation: %s %s', async (type, url) => {
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Source<cit data-id="123"></cit>',
        timestamp: '2026-09-21T13:47:50Z',
        custom_content: {
          annotations: [
            {
              target: { selector: { type: 'html_tag', tag: 'cit', id: '123' } },
              body: {
                source: { type: 'attachment', attachment: { type, url } },
              },
            },
          ],
        },
      };
      const onAttachmentClick = vi.fn();
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          onAttachmentClick={onAttachmentClick}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      );
      if (type === 'text/html') {
        /* A web link keeps the card; its Preview action opens the canvas. */
        await userEvent.click(
          screen.getByRole('button', { name: BasicI18nKeys.Preview }),
        );
        expect(onAttachmentClick).toHaveBeenCalledWith(
          expect.objectContaining({ url, contentType: type }),
          1,
        );
      } else {
        /* A single file citation opens the canvas straight from its marker. */
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(mockOpenCanvas).toHaveBeenCalledWith(
          expect.objectContaining({ url }),
          expect.any(String),
        );
      }
    });

    it.each([false, true])(
      'offers only Open in browser for an external web citation (mobile: %s)',
      async (isMobile) => {
        isMobileMock = isMobile;
        const url = 'https://data.imf.org/en/datasets/IMF.RES:WEO';
        const message: Message = {
          role: MessageRole.Assistant,
          content:
            'Inflation in 2026 increased, as reported by IMF:WEO dataset <cit data-id="123"></cit>',
          timestamp: '2026-09-21T13:47:50Z',
          custom_content: {
            annotations: [
              {
                index: 0,
                target: {
                  selector: { type: 'html_tag', tag: 'cit', id: '123' },
                },
                body: {
                  title: 'World Economic Outlook',
                  source: {
                    type: 'attachment',
                    attachment: {
                      type: 'text/html',
                      url,
                      title: 'World Economic Outlook dataset',
                    },
                  },
                },
              },
            ],
          },
        };
        const open = vi.spyOn(window, 'open').mockImplementation(() => null);
        try {
          render(
            <ConversationMessageItem
              {...defaultProps}
              msg={message}
              index={1}
            />,
          );
          await userEvent.click(
            screen.getByRole('button', {
              name: CitationsI18nKeys.MarkerAriaLabel,
            }),
          );
          expect(
            screen.queryByRole('button', { name: BasicI18nKeys.Preview }),
          ).toBeNull();
          await userEvent.click(
            screen.getByRole('button', {
              name: CitationsI18nKeys.PopupOpenInBrowser,
            }),
          );
          expect(open).toHaveBeenCalledWith(
            url,
            '_blank',
            'noopener,noreferrer',
          );
          expect(mockOpenCanvas).not.toHaveBeenCalled();
        } finally {
          open.mockRestore();
        }
      },
    );

    it.each([false, true])(
      'opens the selected cit document and page after reload (raw format: %s)',
      async (rawFormat) => {
        const entries = [
          { id: 'first', page: 4, file: 'report.pdf' },
          { id: 'grouped', page: 2, file: 'other.pdf' },
          { id: 'grouped', page: 3, file: 'report.pdf' },
        ];
        const annotations = entries.map(({ id, page, file }, index) => ({
          index,
          target: { selector: { type: 'html_tag', tag: 'cit', id } },
          body: {
            selector: { type: 'pdf_bbox', page, x1: 0, y1: 0, x2: 0, y2: 0 },
            source: {
              type: 'attachment',
              attachment: {
                type: 'application/pdf',
                url: `https://example.com/${file}`,
              },
            },
          },
        }));
        const payload = {
          role: MessageRole.Assistant,
          content:
            'First<cit data-id="first"></cit> Group<cit data-id="grouped"></cit>',
          timestamp: '2026-09-09T07:00:00Z',
          ...(rawFormat
            ? {
                custom_fields: {
                  annotations: annotations.map((a) => ({
                    ...a,
                    body: {
                      ...a.body,
                      source: {
                        type: 'attachment',
                        url: a.body.source.attachment.url,
                      },
                    },
                  })),
                },
              }
            : { custom_content: { annotations } }),
        };
        const message: Message = JSON.parse(JSON.stringify(payload));
        render(
          <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
        );
        const markers = () =>
          screen.getAllByRole('button', {
            name: CitationsI18nKeys.MarkerAriaLabelWithPage,
          });
        /*
         * The single-citation marker previews directly; the grouped one keeps
         * the card so its second citation stays reachable through Next.
         */
        await userEvent.click(markers()[0]);
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(mockOpenCanvas).toHaveBeenLastCalledWith(
          expect.objectContaining({
            url: 'https://example.com/report.pdf',
            page: 4,
          }),
          expect.any(String),
        );
        await userEvent.click(markers()[1]);
        await userEvent.click(
          screen.getByRole('button', {
            name: CitationsI18nKeys.PopupNextCitation,
          }),
        );
        await userEvent.click(
          screen.getByRole('button', { name: BasicI18nKeys.Preview }),
        );
        expect(mockOpenCanvas).toHaveBeenLastCalledWith(
          expect.objectContaining({
            url: 'https://example.com/report.pdf',
            page: 3,
            selectedHighlightId: '2',
            highlights: [
              expect.objectContaining({
                id: '2',
                bboxes: [expect.objectContaining({ page: 3 })],
              }),
            ],
          }),
          expect.any(String),
        );
      },
    );
    it('renders every matching html_tag citation in one message', () => {
      const citationIds = Array.from(
        { length: 6 },
        (_, index) => `citation-${index + 1}`,
      );
      const message: Message = {
        role: MessageRole.Assistant,
        content: citationIds
          .map(
            (citationId, index) =>
              `Fact ${index + 1}<cit data-id="${citationId}"></cit>`,
          )
          .join(' '),
        timestamp: '2026-09-08T10:16:43.739Z',
        custom_content: {
          annotations: citationIds.map((citationId) => ({
            target: {
              selector: { type: 'html_tag', tag: 'cit', id: citationId },
            },
            body: {
              title: 'shared-source.pdf',
              source: {
                type: 'attachment',
                attachment: {
                  type: 'application/pdf',
                  url: 'files/shared-source.pdf',
                  title: 'shared-source.pdf',
                },
              },
            },
          })),
        },
      };

      render(
        <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
      );

      expect(
        screen.getAllByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        }),
      ).toHaveLength(6);
    });

    it('opens a persisted XLSX citation mislabeled as PDF in the OOXML canvas with no highlight, rather than falling through to generic attachment preview', async () => {
      /*
       * Before Office citation highlighting existed, every non-PDF citation
       * fell through to the plain-attachment path. This citation carries no
       * selector at all (a legacy annotation, or one the backend previously
       * stripped) — per `openspec/changes/archive/2026-09-10-highlight-office-document-annotations/design.md`'s acceptance criteria, a missing selector
       * still opens the Office document, just with no highlight, rather than
       * falling through.
       */
      const onAttachmentClick = vi.fn();
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Budget<cit data-id="xlsx-1"></cit>',
        timestamp: '2026-09-08T10:16:43.739Z',
        custom_content: {
          annotations: [
            {
              target: {
                selector: { type: 'html_tag', tag: 'cit', id: 'xlsx-1' },
              },
              body: {
                title: 'budget.xlsx',
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/pdf',
                    url: 'files/account/uploads/budget.xlsx',
                    title: 'budget.xlsx',
                  },
                },
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          onAttachmentClick={onAttachmentClick}
        />,
      );

      await userEvent.click(
        screen.getByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        }),
      );

      expect(onAttachmentClick).not.toHaveBeenCalled();
      expect(mockOpenCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          type: AttachmentContentType.Ooxml,
          format: 'xlsx',
        }),
        'budget.xlsx',
      );
      expect(mockOpenCanvas.mock.calls[0][0]).not.toHaveProperty('highlights');
    });

    it('opens a DOCX citation in the OOXML canvas with the right format and the clicked annotation selected', async () => {
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Fact<cit data-id="docx-1"></cit>',
        timestamp: '2026-09-10T10:00:00Z',
        custom_content: {
          annotations: [
            {
              target: {
                selector: { type: 'html_tag', tag: 'cit', id: 'docx-1' },
              },
              body: {
                title: 'report.docx',
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    url: 'files/account/uploads/report.docx',
                    title: 'report.docx',
                  },
                },
                selector: [
                  {
                    type: 'docx_text_range',
                    story: 'body',
                    path: [3, 1],
                    start: 0,
                    end: 5,
                    text: 'Hello',
                  },
                ],
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      );

      /*
       * The single annotation carries no `index`, so its highlight id is
       * derived from its own identity (cit id + selector digest) rather than
       * a fixed position — assert the shape, not a pinned literal (#8907).
       */
      expect(mockOpenCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          type: AttachmentContentType.Ooxml,
          format: 'docx',
          highlights: [expect.objectContaining({ id: expect.any(String) })],
          selectedHighlightId: expect.any(String),
        }),
        'report.docx',
      );
      const [call] = mockOpenCanvas.mock.calls;
      const content = call[0] as {
        highlights: { id: string }[];
        selectedHighlightId: string;
      };
      expect(content.selectedHighlightId).toBe(content.highlights[0].id);
    });

    it('previews the second annotation of a grouped Office citation, not the group primary', async () => {
      const url = 'files/account/uploads/report.docx';
      const makeDocxSelector = (start: number, text: string) => [
        {
          type: 'docx_text_range',
          story: 'body',
          path: [start],
          start: 0,
          end: text.length,
          text,
        },
      ];
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Group<cit data-id="grouped"></cit>',
        timestamp: '2026-09-10T10:00:00Z',
        custom_content: {
          annotations: [
            {
              index: 0,
              target: {
                selector: { type: 'html_tag', tag: 'cit', id: 'grouped' },
              },
              body: {
                title: 'report.docx',
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    url,
                    title: 'report.docx',
                  },
                },
                selector: makeDocxSelector(3, 'First'),
              },
            },
            {
              index: 1,
              target: {
                selector: { type: 'html_tag', tag: 'cit', id: 'grouped' },
              },
              body: {
                title: 'report.docx',
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    url,
                    title: 'report.docx',
                  },
                },
                selector: makeDocxSelector(7, 'Second'),
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      );
      await userEvent.click(
        screen.getByRole('button', {
          name: CitationsI18nKeys.PopupNextCitation,
        }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: BasicI18nKeys.Preview }),
      );

      expect(mockOpenCanvas).toHaveBeenLastCalledWith(
        expect.objectContaining({ selectedHighlightId: '1' }),
        'report.docx',
      );
    });

    it('opens an Office citation with an unresolvable selector rather than falling through to the plain-attachment path', async () => {
      const onAttachmentClick = vi.fn();
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Fact<cit data-id="docx-bad"></cit>',
        timestamp: '2026-09-10T10:00:00Z',
        custom_content: {
          annotations: [
            {
              target: {
                selector: { type: 'html_tag', tag: 'cit', id: 'docx-bad' },
              },
              body: {
                title: 'report.docx',
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    url: 'files/account/uploads/report.docx',
                    title: 'report.docx',
                  },
                },
                selector: [
                  {
                    type: 'docx_text_range',
                    story: 'body',
                    path: [3, 1],
                    start: 5,
                    end: 3,
                    text: 'Hello',
                  },
                ],
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          onAttachmentClick={onAttachmentClick}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      );

      expect(onAttachmentClick).not.toHaveBeenCalled();
      expect(mockOpenCanvas).toHaveBeenCalledWith(
        expect.objectContaining({ type: AttachmentContentType.Ooxml }),
        'report.docx',
      );
    });

    it('falls through a CSV citation to generic attachment preview, unchanged', async () => {
      const onAttachmentClick = vi.fn();
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Data<cit data-id="csv-1"></cit>',
        timestamp: '2026-09-10T10:00:00Z',
        custom_content: {
          annotations: [
            {
              target: {
                selector: { type: 'html_tag', tag: 'cit', id: 'csv-1' },
              },
              body: {
                title: 'export.csv',
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'text/csv',
                    url: 'files/account/uploads/export.csv',
                    title: 'export.csv',
                  },
                },
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          onAttachmentClick={onAttachmentClick}
        />,
      );
      await userEvent.click(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      );

      expect(mockOpenCanvas).not.toHaveBeenCalled();
      expect(onAttachmentClick).toHaveBeenCalledWith(
        expect.objectContaining({ url: 'files/account/uploads/export.csv' }),
        1,
      );
    });
  });
});
