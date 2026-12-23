import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import {
  MessageRole,
  type Annotation,
  type AnnotationSelector,
  type ApplicationVisualizerRegistry,
  type Message,
} from '@epam/ai-dial-chat-shared';
import type { AnnotationGroup } from '@epam/ai-dial-quotations';
import { act, render, screen } from '@testing-library/react';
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
  capturedActions,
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
    it('activating one occurrence of a repeated cit id previews it exactly once with the group-identical annotation and opens no card', async () => {
      const message: Message = {
        role: MessageRole.Assistant,
        content:
          'Alice did X<cit data-id="e1"></cit> Bob did X<cit data-id="e1"></cit>',
        timestamp: '2026-09-11T10:00:00Z',
        custom_content: {
          annotations: [
            {
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
              body: {
                title: 'report.pdf',
                selector: {
                  type: 'pdf_bbox',
                  page: 1,
                  x1: 0,
                  y1: 0,
                  x2: 0,
                  y2: 0,
                },
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/pdf',
                    url: 'https://example.com/report.pdf',
                  },
                },
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
      );

      const markers = screen.getAllByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabel,
      });
      expect(markers).toHaveLength(2);

      await userEvent.click(markers[0]);
      expect(screen.queryByRole('dialog')).toBeNull();

      expect(mockOpenCanvas).toHaveBeenCalledOnce();
      /*
       * `annotationToPdfCanvasContent` resolves the group via
       * `groups.find((g) => g.annotations.includes(annotation))` (F9) — a
       * cloned annotation would fail this lookup and `page` would be
       * `undefined`.
       */
      expect(mockOpenCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'https://example.com/report.pdf',
          page: 1,
        }),
        expect.any(String),
      );
    });

    it('opens the citation card for a single file citation when always-show-citation-card is enabled', async () => {
      vi.mocked(useUiFeatureModule.useUiFeature).mockImplementation(
        (feature) => feature === OverlayFeature.AlwaysShowCitationCard,
      );
      const message: Message = {
        role: MessageRole.Assistant,
        content: 'Alice did X<cit data-id="e1"></cit>',
        timestamp: '2026-09-11T10:00:00Z',
        custom_content: {
          annotations: [
            {
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
              body: {
                title: 'report.pdf',
                selector: {
                  type: 'pdf_bbox',
                  page: 1,
                  x1: 0,
                  y1: 0,
                  x2: 0,
                  y2: 0,
                },
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/pdf',
                    url: 'https://example.com/report.pdf',
                  },
                },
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
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(mockOpenCanvas).not.toHaveBeenCalled();
    });

    it('keeps two distinct cit ids independently previewable when their annotations share quote text and source URL', async () => {
      const sharedQuote = 'Dinosaurs first appeared in the Triassic';
      const sharedUrl = 'https://example.com/report.pdf';
      const message: Message = {
        role: MessageRole.Assistant,
        content:
          'Claim one<cit data-id="e1"></cit> Claim two<cit data-id="e2"></cit>',
        timestamp: '2026-09-12T10:00:00Z',
        custom_content: {
          annotations: [
            {
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
              body: {
                title: 'report.pdf',
                quote: sharedQuote,
                source: {
                  type: 'attachment',
                  attachment: { type: 'application/pdf', url: sharedUrl },
                },
              },
            },
            {
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e2' } },
              body: {
                title: 'report.pdf',
                quote: sharedQuote,
                source: {
                  type: 'attachment',
                  attachment: { type: 'application/pdf', url: sharedUrl },
                },
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
      );

      const markers = screen.getAllByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabel,
      });
      expect(markers).toHaveLength(2);

      await userEvent.click(markers[0]);
      expect(mockOpenCanvas).toHaveBeenCalledOnce();

      await userEvent.click(markers[1]);
      expect(mockOpenCanvas).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('activating repeated markers across two paragraphs previews the canvas each time', async () => {
      const message: Message = {
        role: MessageRole.Assistant,
        content:
          'First paragraph cites this<cit data-id="e1"></cit>.\n\nSecond paragraph cites it again<cit data-id="e1"></cit>.',
        timestamp: '2026-09-13T10:00:00Z',
        custom_content: {
          annotations: [
            {
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
              body: {
                title: 'report.pdf',
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/pdf',
                    url: 'https://example.com/report.pdf',
                  },
                },
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
      );

      const markers = screen.getAllByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabel,
      });
      expect(markers).toHaveLength(2);

      await userEvent.click(markers[0]);
      expect(mockOpenCanvas).toHaveBeenCalledOnce();

      await userEvent.click(markers[1]);
      expect(mockOpenCanvas).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('previews the annotation the card is showing after navigating with Next from a repeated marker', async () => {
      const message: Message = {
        role: MessageRole.Assistant,
        content:
          'Alice did X<cit data-id="e1"></cit> Bob did X<cit data-id="e1"></cit>',
        timestamp: '2026-09-14T10:00:00Z',
        custom_content: {
          annotations: [
            {
              index: 0,
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
              body: {
                title: 'report.pdf',
                selector: {
                  type: 'pdf_bbox',
                  page: 1,
                  x1: 0,
                  y1: 0,
                  x2: 0,
                  y2: 0,
                },
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/pdf',
                    url: 'https://example.com/report.pdf',
                  },
                },
              },
            },
            {
              index: 1,
              target: { selector: { type: 'html_tag', tag: 'cit', id: 'e1' } },
              body: {
                title: 'report.pdf',
                selector: {
                  type: 'pdf_bbox',
                  page: 2,
                  x1: 0,
                  y1: 0,
                  x2: 0,
                  y2: 0,
                },
                source: {
                  type: 'attachment',
                  attachment: {
                    type: 'application/pdf',
                    url: 'https://example.com/report.pdf',
                  },
                },
              },
            },
          ],
        },
      };

      render(
        <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
      );

      const markers = screen.getAllByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabel,
      });
      await userEvent.click(markers[1]);
      await userEvent.click(
        screen.getByRole('button', {
          name: CitationsI18nKeys.PopupNextCitation,
        }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: BasicI18nKeys.Preview }),
      );

      expect(mockOpenCanvas).toHaveBeenCalledOnce();
      expect(mockOpenCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'https://example.com/report.pdf',
          page: 2,
        }),
        expect.any(String),
      );
    });

    /*
     * Fixture trimmed from a user-confirmed reproduction of [#8822](https://github.com/epam/ai-dial-chat/issues/8822): the
     * assistant response's `content`/`custom_content.annotations`, source URL
     * replaced with a test value, execution history/model state omitted.
     * Findings from that payload (recorded in task 4.1 of
     * `openspec/changes/archive/2026-09-16-fix-repeated-citation-popup-identity/tasks.md`):
     * source is a PDF (not the issue's original DOCX); `ff3390`/`7bba1b` each
     * occur twice in `content` against exactly one annotation each (no
     * `index`); `ff3390`'s annotation carries two `pdf_region` selectors. This
     * demonstrates the repeated-occurrence identity bug (F1) this change
     * fixes; it does not demonstrate an intra-set highlight-id collision (F6)
     * — each PDF group here has exactly one annotation, so
     * `annotationsToPdfHighlights` never gathers more than one entry.
     */
    it.each([0, 1, 2, 3])(
      'reproduces issue #8822: repeated PDF citation %i previews in the canvas',
      async (markerIndex) => {
        const message: Message = {
          role: MessageRole.Assistant,
          content:
            '\n\r\n\rBased on the provided document, **David Reynolds** was an independent eye-witness to the incident. \n\nHere are the key details regarding his statement and involvement:\n* **Role:** He was a pedestrian located near the scene of the accident <cit data-id="ff3390"></cit>.\n* **Observations:** \n  * He reported hearing screeching tires and seeing a Honda vehicle spinning immediately after the initial impact <cit data-id="ff3390"></cit>.\n  * He noted that the Mustang involved had absolutely no opportunity to avoid the subsequent collision <cit data-id="7bba1b"></cit>.\n* **Conclusion:** He characterized the entire event as a rapid chain reaction <cit data-id="7bba1b"></cit>.',
          timestamp: '2026-09-16T07:21:28.670Z',
          custom_content: {
            annotations: [
              {
                target: {
                  selector: { type: 'html_tag', tag: 'cit', id: 'ff3390' },
                },
                body: {
                  title: 'max_artificial_claim.pdf',
                  quote:
                    'David Reynolds, a pedestrian crossing nearby, reported, "I heard the screeching tires and turned to see the Honda spinning after the first impact.',
                  selector: [
                    {
                      type: 'pdf_region',
                      page: 1,
                      bbox: { lt: [68.544, 603.504], wh: [455.94, 19.8] },
                    },
                    {
                      type: 'pdf_region',
                      page: 1,
                      bbox: { lt: [68.544, 614.592], wh: [299.268, 19.008] },
                    },
                  ],
                  source: {
                    type: 'attachment',
                    attachment: {
                      type: 'application/pdf',
                      url: 'files/test-bucket/uploads/max_artificial_claim.pdf',
                      title: 'max_artificial_claim.pdf',
                    },
                  },
                },
              },
              {
                target: {
                  selector: { type: 'html_tag', tag: 'cit', id: '7bba1b' },
                },
                body: {
                  title: 'max_artificial_claim.pdf',
                  quote:
                    'The Mustang didn’t have a chance to avoid the collision — it was like a chain reaction."',
                  selector: [
                    {
                      type: 'pdf_region',
                      page: 1,
                      bbox: { lt: [68.544, 624.096], wh: [394.128, 19.8] },
                    },
                  ],
                  source: {
                    type: 'attachment',
                    attachment: {
                      type: 'application/pdf',
                      url: 'files/test-bucket/uploads/max_artificial_claim.pdf',
                      title: 'max_artificial_claim.pdf',
                    },
                  },
                },
              },
            ],
          },
        };

        render(
          <ConversationMessageItem {...defaultProps} msg={message} index={1} />,
        );

        const markers = screen.getAllByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        });
        expect(markers).toHaveLength(4);

        const marker = markers[markerIndex];
        /*
         * A single-citation file marker opens the canvas directly; the file is
         * downloaded from the canvas, so the card's Download is not offered.
         */
        await userEvent.click(marker);
        expect(mockOpenCanvas).toHaveBeenCalledOnce();
        expect(screen.queryByRole('dialog')).toBeNull();
        mockOpenCanvas.mockClear();
        await userEvent.click(marker);
        expect(mockOpenCanvas).toHaveBeenCalledOnce();
      },
    );
  });

  describe('ConversationMessageItem — conversation-level annotation pool', () => {
    const poolAnnotation: Annotation = {
      target: { selector: { type: 'html_tag', tag: 'cit', id: 'pooled-1' } },
      body: {
        title: 'earlier-turn.pdf',
        source: {
          type: 'attachment',
          attachment: {
            type: 'application/pdf',
            url: 'https://example.com/earlier-turn.pdf',
          },
        },
      },
    };
    const poolGroup: AnnotationGroup = {
      groupKey: 'cit:pooled-1',
      sourceUrl: 'https://example.com/earlier-turn.pdf',
      sourceName: 'earlier-turn.pdf',
      annotations: [poolAnnotation],
      primaryAnnotation: poolAnnotation,
    };
    const message: Message = {
      role: MessageRole.Assistant,
      content: 'This claim<cit data-id="pooled-1"></cit> was cited earlier.',
      timestamp: '2026-09-22T10:00:00Z',
    };

    it('renders an interactive citation marker for a citation resolved only from the pool', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          fallbackCitationGroups={[poolGroup]}
        />,
      );

      expect(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      ).toBeTruthy();
    });

    it("invokes the canvas with the pooled annotation's attachment from its marker", async () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          fallbackCitationGroups={[poolGroup]}
        />,
      );

      await userEvent.click(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      );

      expect(mockOpenCanvas).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'https://example.com/earlier-turn.pdf',
        }),
        expect.any(String),
      );
    });

    it('renders literal text for the same message when the pool is empty', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={message}
          index={1}
          fallbackCitationGroups={[]}
        />,
      );

      expect(
        screen.queryByRole('button', {
          name: CitationsI18nKeys.MarkerAriaLabel,
        }),
      ).toBeFalsy();
      expect(
        screen.getByText(
          'This claim<cit data-id="pooled-1"></cit> was cited earlier.',
        ),
      ).toBeTruthy();
    });
  });

  describe('ConversationMessageItem — citation page label', () => {
    const writeText = vi.fn(() => Promise.resolve());

    const makeCitationMessage = (
      attachment: { type: string; url: string; title?: string },
      page?: number,
    ): Message => ({
      role: MessageRole.Assistant,
      content: 'policy number is 555 <cit data-id="00000"></cit>',
      timestamp: '2026-09-21T13:47:50Z',
      custom_content: {
        annotations: [
          {
            target: {
              selector: { type: 'html_tag', tag: 'cit', id: '00000' },
            },
            body: {
              source: { type: 'attachment', attachment },
              selector:
                page == null
                  ? undefined
                  : ({ type: 'pdf_region', page } as AnnotationSelector),
            },
          },
        ],
      },
    });

    beforeEach(() => {
      writeText.mockClear();
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText },
      });
    });

    it('labels a PDF citation with its page', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={makeCitationMessage(
            {
              type: 'application/pdf',
              url: 'files/b/clm.pdf',
              title: 'clm.pdf',
            },
            2,
          )}
          index={1}
        />,
      );
      const marker = screen.getByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabelWithPage,
      });
      expect(marker.textContent).toBe(CitationsI18nKeys.MarkerLabelWithPage);
    });

    it('keeps the plain label when the title already names the page', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={makeCitationMessage(
            {
              type: 'application/pdf',
              url: 'files/b/clm.pdf',
              title: 'clm.pdf, page 2',
            },
            2,
          )}
          index={1}
        />,
      );
      const marker = screen.getByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabel,
      });
      expect(marker.textContent).toBe(CitationsI18nKeys.MarkerLabel);
    });

    it('keeps the plain label for a citation of page 1', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={makeCitationMessage(
            {
              type: 'application/pdf',
              url: 'files/b/clm.pdf',
              title: 'clm.pdf',
            },
            1,
          )}
          index={1}
        />,
      );
      const marker = screen.getByRole('button', {
        name: CitationsI18nKeys.MarkerAriaLabel,
      });
      expect(marker.textContent).toBe(CitationsI18nKeys.MarkerLabel);
    });

    it('keeps the plain label for a citation without a page', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={makeCitationMessage({
            type: 'text/html',
            url: 'https://example.com/page.html',
          })}
          index={1}
        />,
      );
      expect(
        screen.getByRole('button', { name: CitationsI18nKeys.MarkerAriaLabel }),
      ).toBeTruthy();
    });

    it('copies the citation as the same label the marker shows', () => {
      render(
        <ConversationMessageItem
          {...defaultProps}
          msg={makeCitationMessage(
            {
              type: 'application/pdf',
              url: 'files/b/clm.pdf',
              title: 'clm.pdf',
            },
            2,
          )}
          index={1}
        />,
      );
      act(() => capturedActions?.onCopyMarkdown?.());

      expect(writeText).toHaveBeenCalledWith(
        `policy number is 555 ${CitationsI18nKeys.MarkerLabelWithPage}`,
      );
    });
  });
});
