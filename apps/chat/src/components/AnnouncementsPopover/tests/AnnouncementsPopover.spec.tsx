import type { AnnouncementListItem } from '@epam/ai-dial-chat-hooks/conversation';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AnnouncementsPopover from '../AnnouncementsPopover';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options?.count === undefined ? key : `${key}:${String(options.count)}`,
  }),
}));

const makeAnnouncement = (
  overrides?: Partial<AnnouncementListItem>,
): AnnouncementListItem => ({
  title: 'We have upgraded to DIAL 1.43',
  description: "Check what's new:",
  link: { label: 'Changelog', href: 'https://dialx.ai/changelog' },
  ...overrides,
});

const PILL_NAME = /announcementsPopover\.pillLabel/;

const openPopover = async (announcements: AnnouncementListItem[]) => {
  render(<AnnouncementsPopover announcements={announcements} />);
  await userEvent.click(screen.getByRole('button', { name: PILL_NAME }));
};

describe('AnnouncementsPopover', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when there are no announcements', () => {
    const { container } = render(<AnnouncementsPopover announcements={[]} />);

    expect(container.innerHTML).toBe('');
  });

  it('labels the pill with the announcement count', () => {
    render(
      <AnnouncementsPopover
        announcements={[makeAnnouncement(), makeAnnouncement()]}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'announcementsPopover.pillLabel:2' }),
    ).toBeTruthy();
  });

  it('opens the popover when the pill is activated', async () => {
    await openPopover([makeAnnouncement()]);

    expect(screen.getByRole('list')).toBeTruthy();
    expect(screen.getByText('We have upgraded to DIAL 1.43')).toBeTruthy();
  });

  it('closes the popover when the pill is activated again', async () => {
    await openPopover([makeAnnouncement()]);
    await userEvent.click(screen.getByRole('button', { name: PILL_NAME }));

    expect(screen.queryByRole('list')).toBeNull();
  });

  it('closes the popover on an outside click', async () => {
    await openPopover([makeAnnouncement()]);
    await userEvent.click(document.body);

    expect(screen.queryByRole('list')).toBeNull();
  });

  it('closes the popover on Escape and returns focus to the pill', async () => {
    await openPopover([makeAnnouncement()]);

    /*
     * Move focus into the popover first. Without this the pill still holds
     * focus from the opening click, and the assertion below would pass even if
     * nothing ever restored it.
     */
    const link = screen.getByRole('link', { name: /Changelog/ });
    link.focus();
    expect(link.matches(':focus')).toBe(true);

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('list')).toBeNull();
    expect(
      screen.getByRole('button', { name: PILL_NAME }).matches(':focus'),
    ).toBe(true);
  });

  it('renders one list item per announcement in configured order', async () => {
    await openPopover([
      makeAnnouncement({ title: 'First' }),
      makeAnnouncement({ title: 'Second' }),
      makeAnnouncement({ title: 'Third' }),
    ]);

    const titles = screen
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '');
    expect(titles[0]).toContain('First');
    expect(titles[1]).toContain('Second');
    expect(titles[2]).toContain('Third');
  });

  it('renders the row link as an external anchor', async () => {
    await openPopover([makeAnnouncement()]);

    const link = screen.getByRole('link', { name: /Changelog/ });
    expect(link.getAttribute('href')).toBe('https://dialx.ai/changelog');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('renders no anchor for an announcement without a link', async () => {
    await openPopover([makeAnnouncement({ link: null })]);

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('We have upgraded to DIAL 1.43')).toBeTruthy();
  });

  it('renders no description element for an announcement without one', async () => {
    await openPopover([makeAnnouncement({ description: null })]);

    const item = screen.getByRole('listitem');
    expect(item.textContent).toContain('We have upgraded to DIAL 1.43');
    expect(item.textContent).not.toContain("Check what's new:");
  });
});

describe('AnnouncementsPopover — accessibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exposes the collapsed state on the pill without claiming a menu popup', () => {
    render(<AnnouncementsPopover announcements={[makeAnnouncement()]} />);

    const pill = screen.getByRole('button', { name: PILL_NAME });
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    expect(pill.getAttribute('aria-haspopup')).toBeNull();
    // The overlay is unmounted while closed, so nothing to point aria-controls at
    expect(pill.getAttribute('aria-controls')).toBeNull();
  });

  it('renders the overlay without a menu or dialog role', async () => {
    await openPopover([makeAnnouncement()]);

    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('flips aria-expanded when the popover opens', async () => {
    await openPopover([makeAnnouncement()]);

    expect(
      screen
        .getByRole('button', { name: PILL_NAME })
        .getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('points aria-controls at the overlay that holds the region', async () => {
    await openPopover([makeAnnouncement()]);

    const controlledId = screen
      .getByRole('button', { name: PILL_NAME })
      .getAttribute('aria-controls');
    const region = screen.getByRole('region', {
      name: 'announcementsPopover.listAriaLabel',
    });
    /*
     * The Dropdown points aria-controls at its own floating wrapper, which
     * has no role of its own to query by.
     */
    // eslint-disable-next-line testing-library/no-node-access
    const overlay = controlledId ? document.getElementById(controlledId) : null;
    expect(overlay?.contains(region)).toBe(true);
  });

  it('announces the overlay as a labeled region containing a list', async () => {
    await openPopover([makeAnnouncement(), makeAnnouncement()]);

    expect(
      screen.getByRole('region', {
        name: 'announcementsPopover.listAriaLabel',
      }),
    ).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('creates no headings for row titles', async () => {
    await openPopover([makeAnnouncement(), makeAnnouncement()]);

    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('tells assistive technology that row links open a new tab', async () => {
    await openPopover([makeAnnouncement()]);

    expect(
      screen.getByRole('link', {
        name: /announcementsPopover\.opensInNewTab/,
      }),
    ).toBeTruthy();
  });
});

describe('AnnouncementsPopover — height and scrolling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const manyAnnouncements = Array.from({ length: 20 }, (_unused, index) =>
    makeAnnouncement({ title: `Announcement ${index + 1}` }),
  );

  it('renders every configured row rather than truncating the list', async () => {
    await openPopover(manyAnnouncements);

    expect(screen.getAllByRole('listitem')).toHaveLength(20);
  });

  it('scrolls the capped panel instead of letting rows spill onto the page', async () => {
    await openPopover(manyAnnouncements);

    const region = screen.getByRole('region', {
      name: 'announcementsPopover.listAriaLabel',
    });

    // eslint-disable-next-line testing-library/no-node-access
    const panel = region.parentElement;

    expect(panel).toBeTruthy();
    expect(panel?.className).toContain('overflow-y-auto');
  });

  it('lets a keyboard-only user focus the scrollable region', async () => {
    await openPopover(manyAnnouncements);

    const region = screen.getByRole('region', {
      name: 'announcementsPopover.listAriaLabel',
    });
    expect(region.getAttribute('tabindex')).toBe('0');

    region.focus();
    expect(region.matches(':focus')).toBe(true);
  });

  it('moves focus into the region when the popover opens', async () => {
    await openPopover(manyAnnouncements);

    const region = screen.getByRole('region', {
      name: 'announcementsPopover.listAriaLabel',
    });
    /*
     * The Dropdown moves focus to the first tabbable element of the overlay
     * asynchronously, after the portal mounts.
     */
    await waitFor(() => expect(region.matches(':focus')).toBe(true));
  });
});

describe('AnnouncementsPopover — sanitization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('strips script content from a row description', async () => {
    await openPopover([
      makeAnnouncement({ description: '<script>alert(1)</script>Hello' }),
    ]);

    const item = screen.getByRole('listitem');
    expect(item.innerHTML).not.toContain('<script');
    expect(item.textContent).toContain('Hello');
  });

  it('preserves safe markup in a row description', async () => {
    await openPopover([
      makeAnnouncement({ description: 'Check <strong>what is new</strong>' }),
    ]);

    expect(screen.getByText('what is new').tagName).toBe('STRONG');
  });

  it('renders a row title containing markup as literal text', async () => {
    await openPopover([makeAnnouncement({ title: 'Release <b>3.0</b>' })]);

    expect(screen.getByText('Release <b>3.0</b>')).toBeTruthy();
    expect(screen.getByRole('listitem').innerHTML).not.toContain('<b>3.0</b>');
  });
});
