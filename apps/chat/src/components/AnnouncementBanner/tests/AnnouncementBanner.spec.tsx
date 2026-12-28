import type { AnnouncementListItem } from '@epam/ai-dial-chat-hooks/conversation';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppConfig as mockUseAppConfig } from '../../../context/tests/app-config-context-mock';
import { UserConfigStatus } from '../../../types/user-config-status';
import AnnouncementBanner from '../AnnouncementBanner';

const { mockAppConfigState, mockDismiss, mockUseAnnouncementDismissal } =
  vi.hoisted(() => ({
    mockAppConfigState: {
      status: 'ready' as UserConfigStatus,
      announcementHtml: null as string | null,
      announcementTitle: null as string | null,
      announcementDescription: null as string | null,
      announcements: [] as AnnouncementListItem[],
      isDismissed: false,
    },
    mockDismiss: vi.fn(),
    mockUseAnnouncementDismissal: vi.fn(),
  }));

vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
mockUseAppConfig.mockImplementation(() => ({
  status: mockAppConfigState.status,
  config: {
    announcementHtml: mockAppConfigState.announcementHtml,
    announcementTitle: mockAppConfigState.announcementTitle,
    announcementDescription: mockAppConfigState.announcementDescription,
    announcements: mockAppConfigState.announcements,
  },
}));

vi.mock(
  '../../../hooks/useAnnouncementDismissal/useAnnouncementDismissal',
  () => ({ useAnnouncementDismissal: mockUseAnnouncementDismissal }),
);
mockUseAnnouncementDismissal.mockImplementation(() => ({
  isDismissed: mockAppConfigState.isDismissed,
  dismiss: mockDismiss,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options?.title ? `${key}:${String(options.title)}` : key,
  }),
}));

const resetState = () => {
  vi.clearAllMocks();
  mockAppConfigState.status = UserConfigStatus.Ready;
  mockAppConfigState.announcementHtml = null;
  mockAppConfigState.announcementTitle = null;
  mockAppConfigState.announcementDescription = null;
  mockAppConfigState.announcements = [];
  mockAppConfigState.isDismissed = false;
};

const makeAnnouncement = (title: string): AnnouncementListItem => ({
  title,
  description: null,
  link: { label: 'Register', href: 'https://dialx.ai' },
});

describe('AnnouncementBanner — visibility', () => {
  beforeEach(resetState);

  it('renders when only a title is configured', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    render(<AnnouncementBanner />);

    expect(screen.getByText('Welcome to DIAL')).toBeTruthy();
  });

  it('renders when only a description is configured', () => {
    mockAppConfigState.announcementDescription = 'Explore our AI offerings.';
    render(<AnnouncementBanner />);

    expect(screen.getByText('Explore our AI offerings.')).toBeTruthy();
  });

  it('renders when only the legacy message is configured', () => {
    mockAppConfigState.announcementHtml = 'Welcome to <b>DIAL</b>!';
    render(<AnnouncementBanner />);

    expect(screen.getByText('DIAL').tagName).toBe('B');
  });

  it('renders nothing when every announcement field is empty', () => {
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('renders nothing when the fields are empty strings', () => {
    mockAppConfigState.announcementTitle = '';
    mockAppConfigState.announcementDescription = '';
    mockAppConfigState.announcementHtml = '';
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('renders nothing while app-config is loading', () => {
    mockAppConfigState.status = UserConfigStatus.Loading;
    mockAppConfigState.announcementTitle = 'Welcome';
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('renders nothing when app-config errored', () => {
    mockAppConfigState.status = UserConfigStatus.Error;
    mockAppConfigState.announcementTitle = 'Welcome';
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('renders nothing when the announcement has been dismissed', () => {
    mockAppConfigState.announcementTitle = 'Welcome';
    mockAppConfigState.isDismissed = true;
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('dismisses when the close control is clicked', async () => {
    mockAppConfigState.announcementTitle = 'Welcome';
    render(<AnnouncementBanner />);

    await userEvent.click(
      screen.getByRole('button', { name: 'announcementBanner.closeLabel' }),
    );

    expect(mockDismiss).toHaveBeenCalledOnce();
  });
});

describe('AnnouncementBanner — structured layout', () => {
  beforeEach(resetState);

  it('renders the title before the description', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcementDescription = 'Explore our AI offerings.';
    render(<AnnouncementBanner />);

    const region = screen.getByRole('region');
    const text = region.textContent ?? '';
    expect(text.indexOf('Welcome to DIAL')).toBeLessThan(
      text.indexOf('Explore our AI offerings.'),
    );
  });

  it('emphasizes the title without creating a heading', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    render(<AnnouncementBanner />);

    expect(screen.getByText('Welcome to DIAL').className).toContain(
      'dial-small-paragraph-semi-text',
    );
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('renders no description element when the description is unset', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    render(<AnnouncementBanner />);

    expect(screen.getByRole('region').textContent).toBe('Welcome to DIAL');
  });

  it('renders no title element when the title is unset', () => {
    mockAppConfigState.announcementDescription = 'Explore our AI offerings.';
    render(<AnnouncementBanner />);

    expect(screen.getByRole('region').textContent).toBe(
      'Explore our AI offerings.',
    );
  });

  it('ignores the legacy message when structured content is configured', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcementHtml = 'Legacy message';
    render(<AnnouncementBanner />);

    expect(screen.queryByText('Legacy message')).toBeNull();
    expect(screen.getByText('Welcome to DIAL')).toBeTruthy();
  });

  it('truncates on one line with the full text left in the DOM', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcementDescription =
      'A description long enough that it would overrun the banner width.';
    render(<AnnouncementBanner />);

    /*
     * Both spans must truncate independently: the parent is a flex container,
     * where text-overflow does nothing, and a flex item without min-w-0 is
     * hard-clipped with no ellipsis.
     */
    const title = screen.getByText('Welcome to DIAL');
    expect(title.className).toContain('truncate');
    expect(title.className).toContain('min-w-0');

    const paragraph = screen.getByRole('paragraph');
    expect(paragraph.className).toContain('min-w-0');
    expect(paragraph.textContent).toContain(
      'A description long enough that it would overrun the banner width.',
    );
  });

  it('truncates a long title so it cannot push the description out unclipped', () => {
    mockAppConfigState.announcementTitle =
      'A title long enough on its own to consume the entire banner line width';
    mockAppConfigState.announcementDescription = 'And a description after it.';
    render(<AnnouncementBanner />);

    const title = screen.getByText(
      'A title long enough on its own to consume the entire banner line width',
    );
    expect(title.className).toContain('truncate');
    expect(title.className).toContain('min-w-0');
  });

  it('renders description links in the accent colour with an underline', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcementDescription =
      'A cleaner UI. <a href="https://example.com">Learn more</a>';
    render(<AnnouncementBanner />);

    /*
     * Both sanitizers strip `style` and `class`, so nothing in the operator's
     * HTML can make a link look like one — the wrapper has to. The styling
     * lives on the wrapper around the injected markup, which is CSS-level
     * behavior with no semantic query equivalent.
     */
    const link = screen.getByRole('link', { name: 'Learn more' });
    // eslint-disable-next-line testing-library/no-node-access
    const description = link.parentElement;

    expect(description?.className).toContain('[&_a]:text-accent');
    expect(description?.className).toContain('[&_a]:underline');
  });

  it('keeps the close control outside the truncating container', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    render(<AnnouncementBanner />);

    const closeButton = screen.getByRole('button', {
      name: 'announcementBanner.closeLabel',
    });
    const paragraph = screen.getByRole('paragraph');
    expect(paragraph.contains(closeButton)).toBe(false);
  });

  it('starts the text at the leading edge rather than centering it', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    render(<AnnouncementBanner />);

    const paragraph = screen.getByRole('paragraph');
    expect(paragraph.className).toContain('text-start');
    expect(paragraph.className).not.toContain('text-center');
  });
});

describe('AnnouncementBanner — expanding clipped text', () => {
  const VISIBLE_WIDTH = 100;
  const EXPAND_NAME = 'announcementBanner.expandLabel';
  const COLLAPSE_NAME = 'announcementBanner.collapseLabel';

  /*
   * jsdom lays nothing out, so every element reports zero for both widths and
   * the banner would never consider its text clipped. Stubbing the pair on the
   * prototype is the only way to reach the disclosure control from a unit
   * test.
   */
  const stubWidths = (scrollWidth: number) => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => VISIBLE_WIDTH,
    });
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get: () => scrollWidth,
    });
  };

  beforeEach(() => {
    resetState();
    mockAppConfigState.announcementTitle = 'Welcome to the new DIAL Chat';
    mockAppConfigState.announcementDescription =
      'Our first release — a cleaner UI and faster answers.';
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth');
  });

  it('offers no disclosure control while the whole text is visible', () => {
    stubWidths(VISIBLE_WIDTH);
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('button', { name: EXPAND_NAME })).toBeNull();
  });

  it('offers a disclosure control once the text is clipped', () => {
    stubWidths(VISIBLE_WIDTH * 3);
    render(<AnnouncementBanner />);

    const toggle = screen.getByRole('button', { name: EXPAND_NAME });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(
      screen.getByRole('paragraph').id,
    );
  });

  it('reveals the full text when the control is used', async () => {
    stubWidths(VISIBLE_WIDTH * 3);
    render(<AnnouncementBanner />);

    await userEvent.click(screen.getByRole('button', { name: EXPAND_NAME }));

    /*
     * Clipping is what hides the text, so the fix is the absence of the class
     * that clips — there is no semantic query for "no longer truncated".
     */
    expect(
      screen.getByText('Welcome to the new DIAL Chat').className,
    ).not.toContain('truncate');
    expect(
      screen.getByText('Our first release — a cleaner UI and faster answers.')
        .className,
    ).not.toContain('truncate');
  });

  it('reports the expanded state and offers the way back', async () => {
    stubWidths(VISIBLE_WIDTH * 3);
    render(<AnnouncementBanner />);

    await userEvent.click(screen.getByRole('button', { name: EXPAND_NAME }));

    const toggle = screen.getByRole('button', { name: COLLAPSE_NAME });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    await userEvent.click(toggle);

    expect(
      screen.getByText('Welcome to the new DIAL Chat').className,
    ).toContain('truncate');
  });

  /*
   * Expanded text no longer overflows, so a fresh measurement would report
   * nothing hidden and take the control away mid-interaction — leaving the
   * banner stuck open.
   */
  it('keeps the control available after expanding', async () => {
    stubWidths(VISIBLE_WIDTH * 3);
    render(<AnnouncementBanner />);

    await userEvent.click(screen.getByRole('button', { name: EXPAND_NAME }));
    stubWidths(VISIBLE_WIDTH);

    expect(screen.getByRole('button', { name: COLLAPSE_NAME })).toBeTruthy();
  });

  it('renders no disclosure control in the legacy layout, which wraps', () => {
    stubWidths(VISIBLE_WIDTH * 3);
    mockAppConfigState.announcementTitle = null;
    mockAppConfigState.announcementDescription = null;
    mockAppConfigState.announcementHtml = 'A long legacy announcement message';
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('button', { name: EXPAND_NAME })).toBeNull();
  });
});

describe('AnnouncementBanner — announcements pill', () => {
  beforeEach(resetState);

  const PILL_NAME = /announcementsPopover\.pillLabel/;

  it('renders the pill when announcements are configured', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcements = [
      makeAnnouncement('Upgraded to 1.43'),
      makeAnnouncement('AI:Run Mission 2026'),
    ];
    render(<AnnouncementBanner />);

    expect(screen.getByRole('button', { name: PILL_NAME })).toBeTruthy();
  });

  it('renders no pill when there are no announcements', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('button', { name: PILL_NAME })).toBeNull();
  });

  it('places the pill between the text and the close control', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcements = [makeAnnouncement('Upgraded to 1.43')];
    render(<AnnouncementBanner />);

    const paragraph = screen.getByRole('paragraph');
    const pill = screen.getByRole('button', { name: PILL_NAME });
    const closeButton = screen.getByRole('button', {
      name: 'announcementBanner.closeLabel',
    });

    /*
     * `compareDocumentPosition` reports document order without walking the
     * DOM tree, so it establishes the pill sits between the text and the
     * close control regardless of intermediate wrapper markup.
     */
    expect(
      paragraph.compareDocumentPosition(pill) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      pill.compareDocumentPosition(closeButton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps the pill outside the truncating text container', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcements = [makeAnnouncement('Upgraded to 1.43')];
    render(<AnnouncementBanner />);

    const paragraph = screen.getByRole('paragraph');
    const pill = screen.getByRole('button', { name: PILL_NAME });
    expect(paragraph.contains(pill)).toBe(false);
  });

  it('renders no pill in the legacy layout', () => {
    mockAppConfigState.announcementHtml = 'Welcome!';
    mockAppConfigState.announcements = [makeAnnouncement('Upgraded to 1.43')];
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('button', { name: PILL_NAME })).toBeNull();
  });

  /*
   * The popover is hidden along with the banner, so the entries behind the pill
   * have to key the dismissal too — otherwise publishing a new announcement
   * leaves the banner closed for everyone who dismissed the previous one
   * ([#8827](https://github.com/epam/ai-dial-chat/issues/8827)).
   */
  it('keys dismissal on the announcements behind the pill', () => {
    const announcements = [makeAnnouncement('Upgraded to 1.43')];
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcements = announcements;
    render(<AnnouncementBanner />);

    expect(mockUseAnnouncementDismissal).toHaveBeenCalledWith(
      expect.objectContaining({ items: announcements }),
    );
  });
});

describe('AnnouncementBanner — legacy layout', () => {
  beforeEach(resetState);

  it('keeps the centered layout for a legacy-only announcement', () => {
    mockAppConfigState.announcementHtml = 'Welcome!';
    render(<AnnouncementBanner />);

    const content = screen.getByText('Welcome!');
    expect(content.className).toContain('dial-small-paragraph-semi-text');
    /*
     * Links are underlined here, not by operator-authored style attributes,
     * which the sanitizer strips.
     */
    expect(content.className).toContain('[&_a]:underline');
    expect(screen.getByRole('region').className).toContain('justify-center');
  });

  it('keeps each <p> of a multi-paragraph message as its own line', () => {
    mockAppConfigState.announcementHtml =
      '<p>Upgraded to 1.47</p> <p>Prefer the old interface?</p>';
    render(<AnnouncementBanner />);

    const paragraphs = screen.getAllByRole('paragraph');
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0].textContent).toBe('Upgraded to 1.47');
    expect(paragraphs[1].textContent).toBe('Prefer the old interface?');
  });

  it('keeps <u> in the legacy message', () => {
    mockAppConfigState.announcementHtml = '<p><u>Read this</u></p>';
    render(<AnnouncementBanner />);

    expect(screen.getByText('Read this').tagName).toBe('U');
  });

  it('strips operator-authored style attributes from the legacy message', () => {
    mockAppConfigState.announcementHtml =
      '<a href="https://dialx.ai" style="text-decoration: underline;">ChangeLog</a>';
    render(<AnnouncementBanner />);

    const link = screen.getByText('ChangeLog');

    expect(link.getAttribute('style')).toBeNull();
  });

  it('keeps a legacy link opening in a new tab with the opener severed', () => {
    mockAppConfigState.announcementHtml =
      '<a href="https://dialx.ai" target="_blank" rel="noreferrer">ChangeLog</a>';
    render(<AnnouncementBanner />);

    const link = screen.getByText('ChangeLog');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});

describe('AnnouncementBanner — accessibility', () => {
  beforeEach(resetState);

  it('names the region after the configured title', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    render(<AnnouncementBanner />);

    expect(
      screen.getByRole('region', {
        name: 'announcementBanner.regionAriaLabelWithTitle:Welcome to DIAL',
      }),
    ).toBeTruthy();
  });

  it('falls back to the generic region name when no title is configured', () => {
    mockAppConfigState.announcementDescription = 'Explore our AI offerings.';
    render(<AnnouncementBanner />);

    expect(
      screen.getByRole('region', {
        name: 'announcementBanner.regionAriaLabel',
      }),
    ).toBeTruthy();
  });

  it('exposes the legacy banner as a named region', () => {
    mockAppConfigState.announcementHtml = 'Welcome!';
    render(<AnnouncementBanner />);

    expect(
      screen.getByRole('region', {
        name: 'announcementBanner.regionAriaLabel',
      }),
    ).toBeTruthy();
  });
});

describe('AnnouncementBanner — RTL', () => {
  beforeEach(resetState);

  /*
   * The banner has no direction-aware JS: it mirrors purely through logical
   * properties inherited from the `dir` attribute, so a physical-direction
   * utility sneaking in is the only way it can break under rtl.
   */
  const PHYSICAL_CLASS =
    /\b(ml|mr|pl|pr|left|right|border-l|border-r)-|\btext-(left|right)\b/;

  it('uses only logical direction utilities', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    mockAppConfigState.announcementDescription = 'Explore our AI offerings.';
    const { container } = render(<AnnouncementBanner />);

    /*
     * Scanning every rendered element's className for a physical-direction
     * Tailwind utility is CSS-level behavior with no semantic query
     * equivalent (this repo's spec conventions carve out this exact case).
     */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const classNames = Array.from(container.querySelectorAll('*'))
      .map((element) => element.className)
      .filter((name): name is string => typeof name === 'string');

    classNames.forEach((name) => expect(name).not.toMatch(PHYSICAL_CLASS));
  });

  it('renders the same markup under dir="rtl"', () => {
    mockAppConfigState.announcementTitle = 'Welcome to DIAL';
    document.documentElement.dir = 'rtl';

    render(<AnnouncementBanner />);

    expect(screen.getByText('Welcome to DIAL')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'announcementBanner.closeLabel' }),
    ).toBeTruthy();

    document.documentElement.dir = '';
  });
});

describe('AnnouncementBanner — sanitization', () => {
  beforeEach(resetState);

  it('renders the title as text rather than markup', () => {
    mockAppConfigState.announcementTitle = 'Release <b>3.0</b>';
    render(<AnnouncementBanner />);

    expect(screen.getByText('Release <b>3.0</b>')).toBeTruthy();
    expect(screen.getByRole('region').innerHTML).not.toContain('<b>3.0</b>');
  });

  it('preserves safe markup in the description', () => {
    mockAppConfigState.announcementDescription =
      'Explore our <strong>AI offerings</strong>.';
    render(<AnnouncementBanner />);

    expect(screen.getByText('AI offerings').tagName).toBe('STRONG');
  });

  it('strips disallowed elements such as <script> from the description', () => {
    mockAppConfigState.announcementDescription =
      '<script>alert(1)</script>Hello';
    render(<AnnouncementBanner />);

    expect(screen.getByRole('region').innerHTML).not.toContain('<script');
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('strips inline event handlers from the description', () => {
    mockAppConfigState.announcementDescription =
      '<img src=x onerror="alert(1)">Hello';
    render(<AnnouncementBanner />);

    expect(screen.getByRole('region').innerHTML).not.toContain('onerror');
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('neutralizes javascript: URLs in the description', () => {
    mockAppConfigState.announcementDescription =
      '<a href="javascript:alert(1)">click</a>';
    render(<AnnouncementBanner />);

    const link = screen.getByText('click');
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBeNull();
  });

  it('strips block-level markup from the description, which is one line', () => {
    mockAppConfigState.announcementTitle = 'DIAL 1.47';
    mockAppConfigState.announcementDescription = '<p>Check the changelog</p>';
    render(<AnnouncementBanner />);

    /*
     * The structured layout truncates to a single line, so <p> stays out of
     * its allowlist even though the legacy banner accepts it.
     */
    expect(screen.getAllByRole('paragraph')).toHaveLength(1);
    expect(screen.getByText('Check the changelog').tagName).toBe('SPAN');
  });

  it('preserves an allowed description link with a safe href', () => {
    mockAppConfigState.announcementDescription =
      'Explore <a href="https://dialx.ai">DIAL</a>!';
    render(<AnnouncementBanner />);

    const link = screen.getByText('DIAL');
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('https://dialx.ai');
  });

  it('strips disallowed elements from the legacy message', () => {
    mockAppConfigState.announcementHtml = '<script>alert(1)</script>Hello';
    render(<AnnouncementBanner />);

    expect(screen.getByRole('region').innerHTML).not.toContain('<script');
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('neutralizes javascript: URLs in the legacy message', () => {
    mockAppConfigState.announcementHtml = '<a href="javascript:alert(1)">x</a>';
    render(<AnnouncementBanner />);

    const link = screen.getByText('x');
    expect(link.getAttribute('href')).toBeNull();
  });

  it('renders nothing when the legacy message sanitizes away entirely', () => {
    mockAppConfigState.announcementHtml = '<script>alert(1)</script>';
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('region')).toBeNull();
  });

  it('renders nothing when the description sanitizes away and no title is set', () => {
    mockAppConfigState.announcementDescription = '<script>alert(1)</script>';
    render(<AnnouncementBanner />);

    expect(screen.queryByRole('region')).toBeNull();
  });
});
