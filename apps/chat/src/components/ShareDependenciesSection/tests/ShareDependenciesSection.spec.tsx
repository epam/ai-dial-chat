import type { ShareDependencies } from '@epam/ai-dial-chat-hooks/sharing';
import {
  PublishDependencyType,
  type PublishDependency,
} from '@epam/ai-dial-publish-panel';
import { ShareLinkAccess, SharePopover } from '@epam/ai-dial-share';
import {
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  advanceSkeletonTime,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
  getStatusRegions,
  queryBusyRegion,
} from '../../../../../../tools/testing/skeleton.mjs';
import { PublishI18nKeys } from '../../../constants/translation-keys';
import en from '../../../i18n/locales/en.json';
import ShareDependenciesSection from '../ShareDependenciesSection';

const i18n = i18next.createInstance();

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: i18n.t.bind(i18n) }),
}));

const LOADING_TEXT = 'Checking what is included…';
const PHYSICAL_DIRECTION_CLASS =
  /(^|\s)(ml|mr|pl|pr|left|right|text-left|text-right|border-l|border-r|rounded-l|rounded-r)(-|\s|$)/;

/* A fixed pixel width (`w-96`, `min-w-[320px]`) would overflow a narrow popover; `min-w-0` and fractions do not. */
const FIXED_WIDTH_CLASS = /(^|\s)(min-w|w)-(\[|[1-9]\d*(\s|$))/;

const toolset: PublishDependency = {
  id: 'toolsets/b/Search__1.0.0',
  name: 'Search',
  version: '1.0.0',
  type: PublishDependencyType.Toolset,
  location: '',
};
const agent: PublishDependency = {
  id: 'applications/b/Agent__1.0.0',
  name: 'Agent',
  version: '1.0.0',
  type: PublishDependencyType.Application,
  location: '',
};
const skill: PublishDependency = {
  id: 'skills/other/Docs',
  name: 'Docs',
  type: PublishDependencyType.Skill,
  location: '',
};

const answer = (
  overrides: Partial<ShareDependencies> = {},
): ShareDependencies => ({
  isComplete: true,
  hasUnexpandedApplications: false,
  shared: [],
  notShared: [],
  ...overrides,
});

interface SectionProps {
  dependencies?: ShareDependencies;
  isLoading?: boolean;
  entityKey?:
    | PublishI18nKeys.DependenciesEntityApplication
    | PublishI18nKeys.DependenciesEntityConversation;
}

const section = ({
  dependencies,
  isLoading = false,
  entityKey = PublishI18nKeys.DependenciesEntityApplication,
}: SectionProps = {}) => (
  <ShareDependenciesSection
    dependencies={dependencies}
    isLoading={isLoading}
    entityKey={entityKey}
  />
);

const renderSection = (props?: SectionProps) => render(section(props));

/* The "Not shared" warning is a note too, and the live region repeats the notice text, so the notice is picked by role and text. */
const getNotice = (): HTMLElement | undefined =>
  screen
    .queryAllByRole('note')
    .find((note) => /We couldn't check/.test(note.textContent ?? ''));

describe('ShareDependenciesSection', () => {
  beforeAll(async () => {
    await i18n.init({
      lng: 'en',
      resources: { en: { translation: en } },
      interpolation: { escapeValue: false },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows "Included in the link" and "Not shared" together, each with its row', () => {
    renderSection({
      dependencies: answer({ shared: [toolset], notShared: [skill] }),
    });

    const included = screen.getByRole('region', {
      name: 'Included in the link',
    });
    const notShared = screen.getByRole('region', { name: 'Not shared' });
    expect(within(included).getByText('Search')).toBeTruthy();
    expect(within(included).getByText('Toolset')).toBeTruthy();
    expect(within(notShared).getByText('Docs')).toBeTruthy();
    expect(
      within(notShared).getByText(
        "These items can't be shared: they belong to other people or are no longer available. This application may not work fully for people who open the link.",
      ),
    ).toBeTruthy();
  });

  it('shows only "Included in the link" when nothing is left out', () => {
    renderSection({ dependencies: answer({ shared: [toolset] }) });

    expect(
      screen.getByRole('region', { name: 'Included in the link' }),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Not shared' })).toBeNull();
  });

  it('shows only "Not shared" when nothing is included', () => {
    renderSection({ dependencies: answer({ notShared: [skill] }) });

    expect(screen.getByRole('region', { name: 'Not shared' })).toBeTruthy();
    expect(
      screen.queryByRole('region', { name: 'Included in the link' }),
    ).toBeNull();
  });

  it.each([
    ['empty lists', answer()],
    ['no answer', undefined],
  ])('shows no section and no notice for %s', (_name, dependencies) => {
    renderSection({ dependencies });

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
    expect(
      getStatusRegions().filter((region) => region.textContent !== ''),
    ).toEqual([]);
    expect(queryBusyRegion()).toBeNull();
  });

  it('shows the notice together with both lists when the dependencies are incomplete', () => {
    renderSection({
      dependencies: answer({
        isComplete: false,
        shared: [toolset],
        notShared: [skill],
      }),
    });

    expect(getNotice()?.textContent).toBe(
      "We couldn't check what this application depends on. Some items may not be shared.",
    );
    const included = screen.getByRole('region', {
      name: 'Included in the link',
    });
    const notShared = screen.getByRole('region', { name: 'Not shared' });
    expect(within(included).getByText('Search')).toBeTruthy();
    expect(within(notShared).getByText('Docs')).toBeTruthy();
  });

  it('adds the nested-dependencies note to the known lists of an incomplete answer', () => {
    renderSection({
      dependencies: answer({
        isComplete: false,
        hasUnexpandedApplications: true,
        shared: [agent],
      }),
    });

    expect(
      screen.getByText(/uses applications whose own dependencies are not/),
    ).toBeTruthy();
    expect(getNotice()).toBeTruthy();
  });

  it('names a conversation in the notice and the descriptions', () => {
    renderSection({
      dependencies: answer({ isComplete: false }),
      entityKey: PublishI18nKeys.DependenciesEntityConversation,
    });

    expect(screen.getByRole('note').textContent).toBe(
      "We couldn't check what this conversation depends on. Some items may not be shared.",
    );
  });

  it('describes the included items as view-only', () => {
    renderSection({ dependencies: answer({ shared: [toolset] }) });

    expect(
      screen.getByText(
        'People who open the link can also view these items, so this application works for them.',
      ),
    ).toBeTruthy();
  });

  it('adds the nested note when an included application was not expanded', () => {
    renderSection({
      dependencies: answer({
        shared: [agent, toolset],
        hasUnexpandedApplications: true,
      }),
    });

    expect(
      screen.getByText(
        /This application uses applications whose own dependencies are not included\./,
      ),
    ).toBeTruthy();
  });

  it('leaves the nested note out when every included application was expanded, even if one is listed', () => {
    renderSection({
      dependencies: answer({
        shared: [agent, toolset],
        hasUnexpandedApplications: false,
      }),
      entityKey: PublishI18nKeys.DependenciesEntityConversation,
    });

    expect(screen.getByText('Agent')).toBeTruthy();
    expect(screen.queryByText(/own dependencies are not included/)).toBeNull();
  });

  it('words the nested note for a conversation', () => {
    renderSection({
      dependencies: answer({
        shared: [agent],
        hasUnexpandedApplications: true,
      }),
      entityKey: PublishI18nKeys.DependenciesEntityConversation,
    });

    expect(
      screen.getByText(
        /This conversation uses applications whose own dependencies are not included\./,
      ),
    ).toBeTruthy();
  });

  it('leaves the nested note out when no included item is an application', () => {
    renderSection({ dependencies: answer({ shared: [toolset] }) });

    expect(screen.queryByText(/own dependencies are not included/)).toBeNull();
  });

  it('uses the conversation noun for a conversation', () => {
    renderSection({
      dependencies: answer({ shared: [toolset] }),
      entityKey: PublishI18nKeys.DependenciesEntityConversation,
    });

    expect(
      screen.getByText(/so this conversation works for them/),
    ).toBeTruthy();
  });

  describe('compact lists', () => {
    const getHeadingClass = (name: string) =>
      screen.getByRole('heading', { name }).className;

    it('draws both lists in the compact density: smaller headings and names', () => {
      renderSection({
        dependencies: answer({ shared: [toolset], notShared: [skill] }),
      });

      expect(getHeadingClass('Included in the link')).toContain(
        'dial-small-semi-text',
      );
      expect(getHeadingClass('Not shared')).toContain('dial-small-semi-text');
      expect(screen.getByText('Search').className).toContain(
        'dial-small-semi-text',
      );
      expect(screen.getByText('Search').className).not.toContain(
        'dial-body-semi-text',
      );
      expect(screen.getByText('Docs').className).toContain(
        'dial-tiny-semi-text',
      );
    });

    it('adds no scrolling or shrinking classes to either list, because the popover slot is the only scroller', () => {
      renderSection({
        dependencies: answer({ shared: [toolset], notShared: [skill] }),
      });

      for (const title of ['Included in the link', 'Not shared']) {
        const section = screen.getByRole('region', { name: title });
        const list = within(section).getByRole('list');
        expect(section.className).not.toContain('min-h-0');
        expect(section.className).not.toContain('overflow');
        expect(list.className).not.toContain('overflow');
        expect(within(list).queryByRole('heading', { name: title })).toBeNull();
      }
    });

    it('keeps the incomplete notice outside every list', () => {
      renderSection({
        dependencies: answer({ isComplete: false, shared: [toolset] }),
      });

      const notice = getNotice();
      expect(within(screen.getByRole('list')).queryByRole('note')).toBeNull();
      expect(
        within(screen.getByRole('list')).queryByText(/We couldn't check/),
      ).toBeNull();
      expect(notice).toBeTruthy();
    });
  });

  describe('the incomplete notice announcement', () => {
    const NOTICE =
      "We couldn't check what this application depends on. Some items may not be shared.";

    it('is spoken once, by a region that was mounted before the notice appeared', () => {
      vi.useFakeTimers();
      const { rerender } = renderSection({ dependencies: undefined });
      const regions = getStatusRegions();
      expect(regions.every((region) => region.textContent === '')).toBe(true);

      rerender(section({ dependencies: answer({ isComplete: false }) }));

      const announcing = regions.filter(
        (region) => region.textContent === NOTICE,
      );
      expect(announcing).toHaveLength(1);
      expect(getStatusRegions()).toContain(announcing[0]);
    });

    it('is drawn as static content that is not a live region itself', () => {
      renderSection({ dependencies: answer({ isComplete: false }) });

      const notice = screen.getByRole('note');
      expect(notice.textContent).toBe(NOTICE);
      expect(notice.getAttribute('aria-live')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(
        getStatusRegions().filter((region) => region.textContent === NOTICE),
      ).toHaveLength(1);
    });

    it('is cleared from the region, and removed from the page, once the dependencies are complete again', () => {
      const { rerender } = renderSection({
        dependencies: answer({ isComplete: false }),
      });
      const region = getStatusRegions().find(
        (candidate) => candidate.textContent === NOTICE,
      );
      expect(region).toBeTruthy();

      rerender(section({ dependencies: answer({ shared: [toolset] }) }));

      expect(getStatusRegions()).toContain(region);
      expect(region?.textContent).not.toBe(NOTICE);
      expect(screen.queryByRole('note')).toBeNull();
    });
  });

  describe('announcements', () => {
    it('announces the included count in a region that was mounted before the answer', () => {
      vi.useFakeTimers();
      const { rerender } = renderSection({ dependencies: undefined });
      const regions = getStatusRegions();

      rerender(section({ dependencies: answer({ shared: [toolset, agent] }) }));

      const announced = regions.find(
        (region) => region.textContent === '2 items are included in the link',
      );
      expect(announced).toBeTruthy();
      expect(getStatusRegions()).toContain(announced);
    });

    it('announces the not-shared count with its own wording', () => {
      vi.useFakeTimers();
      const { rerender } = renderSection({ dependencies: undefined });

      rerender(section({ dependencies: answer({ notShared: [skill] }) }));

      expect(getStatusRegions().map((region) => region.textContent)).toContain(
        '1 item cannot be shared',
      );
    });
  });

  describe('loading skeleton', () => {
    it('draws one skeleton for the first answer and announces the loading text once', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderSection({ isLoading: true }),
        settle: ({ rerender }) =>
          rerender(
            section({
              dependencies: answer({ shared: [toolset] }),
              isLoading: false,
            }),
          ),
        loadingLabel: LOADING_TEXT,
        querySettled: () => screen.queryByText('Search'),
      });
    });

    it('holds the incomplete notice behind the skeleton until it has met its minimum time', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderSection({ isLoading: true }),
        settle: ({ rerender }) =>
          rerender(
            section({
              dependencies: answer({ isComplete: false }),
              isLoading: false,
            }),
          ),
        loadingLabel: LOADING_TEXT,
        querySettled: () => screen.queryByRole('note'),
      });
    });

    it('draws no skeleton and announces nothing for an answer that arrives within the show delay', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () => renderSection({ isLoading: true }),
        settle: ({ rerender }) =>
          rerender(
            section({
              dependencies: answer({ shared: [toolset] }),
              isLoading: false,
            }),
          ),
        loadingLabel: LOADING_TEXT,
        querySettled: () => screen.queryByText('Search'),
      });
    });

    it('shows only the skeleton while the first answer is awaited: no rows, no notice, no Not shared list', () => {
      vi.useFakeTimers();
      renderSection({ isLoading: true });
      act(() => {
        advanceSkeletonTime(SKELETON_MIN_DURATION_MS);
      });

      expect(queryBusyRegion()).toBeTruthy();
      expect(screen.queryByRole('list')).toBeNull();
      expect(screen.queryByRole('note')).toBeNull();
      expect(screen.queryByText('Not shared')).toBeNull();
      expect(
        getStatusRegions().filter((region) =>
          region.textContent?.includes("couldn't check"),
        ),
      ).toEqual([]);
    });

    it('keeps the lists on screen and draws no skeleton while a later request loads', () => {
      vi.useFakeTimers();
      const dependencies = answer({ shared: [toolset], notShared: [skill] });
      const { rerender } = renderSection({ dependencies });

      rerender(section({ dependencies, isLoading: true }));
      act(() => {
        advanceSkeletonTime(
          SKELETON_MIN_DURATION_MS + SKELETON_REVEAL_DURATION_MS,
        );
      });

      expect(queryBusyRegion()).toBeNull();
      expect(screen.getByText('Search')).toBeTruthy();
      expect(screen.getByText('Docs')).toBeTruthy();
      expect(
        getStatusRegions().map((region) => region.textContent),
      ).not.toContain(LOADING_TEXT);
    });
  });

  describe('direction and phone width', () => {
    const getClassNames = (root: ParentNode): string[] =>
      // eslint-disable-next-line testing-library/no-node-access -- reading every class of the rendered tree is the point of the guard
      Array.from(root.querySelectorAll('[class]')).map(
        (element) => element.getAttribute('class') ?? '',
      );

    it('renders only logical direction classes in a right-to-left page', () => {
      const { container } = render(
        <div dir="rtl">
          {section({
            dependencies: answer({
              shared: [agent, toolset],
              notShared: [skill],
            }),
          })}
        </div>,
      );
      const { container: incomplete } = render(
        <div dir="rtl">
          {section({ dependencies: answer({ isComplete: false }) })}
        </div>,
      );

      expect(screen.getAllByRole('listitem')).toHaveLength(3);
      for (const className of [
        ...getClassNames(container),
        ...getClassNames(incomplete),
      ]) {
        expect(className).not.toMatch(PHYSICAL_DIRECTION_CLASS);
      }
    });

    it('lets the popover slot cap the block on a narrow screen without sideways overflow, the slot being the only scroller', () => {
      render(
        <div style={{ width: 320 }}>
          <SharePopover
            url="https://example.com/catalog/shared/abc"
            isLoading={false}
            error={null}
            access={[ShareLinkAccess.View]}
            canEditAccess
            onAccessChange={vi.fn()}
            onClose={vi.fn()}
            dependenciesSlot={section({
              dependencies: answer({
                shared: [agent, toolset],
                notShared: [skill],
              }),
            })}
          />
        </div>,
      );

      const included = screen.getByRole('region', {
        name: 'Included in the link',
      });
      /* The scroll container has no role of its own, so it is reached from the section it holds. */
      // eslint-disable-next-line testing-library/no-node-access
      const slot = included.parentElement as HTMLElement;
      expect(slot.className).toContain('overflow-x-clip');
      expect(slot.className).toContain('overflow-y-auto');
      expect(slot.className).toContain('*:shrink-0');
      expect(slot.className).toContain('max-w-full');
      expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
      expect(
        getClassNames(slot).some((className) =>
          FIXED_WIDTH_CLASS.test(className),
        ),
      ).toBe(false);
    });
  });
});
