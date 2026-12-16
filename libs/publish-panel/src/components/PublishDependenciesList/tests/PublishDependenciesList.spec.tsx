import { SKELETON_DELAY_MS } from '@epam/ai-dial-ui-kit';
import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PUBLISH_PANEL_CLASS } from '../../../constants/public-class-names';
import {
  PublishDependenciesAppearance,
  PublishDependenciesDensity,
} from '../../../models/publish-dependencies-list';
import type { PublishDependency } from '../../../models/publish-dependency';
import { PublishDependencyType } from '../../../models/publish-dependency';
import { PHYSICAL_DIRECTION_CLASS } from '../../../tests/rtl';
import { PublishDependenciesList } from '../PublishDependenciesList';

/* The real icons draw images and glyphs a test cannot read by role; these state which icon a row asked for. */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  /* States which variant the section asked for, which the real notification only shows as styling. */
  Notification: (props: { variant: unknown; message: string }) => (
    <p data-variant={String(props.variant)} role="note">
      {props.message}
    </p>
  ),
  FileIcon: ({
    type,
    name,
    size,
  }: {
    type: string;
    name: string;
    size?: number;
  }) => (
    <span data-size={size}>
      file-icon:{type}:{name}
    </span>
  ),
}));
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  DeploymentIcon: ({
    src,
    initialsName,
    size,
  }: {
    src?: string;
    initialsName: string;
    size?: number;
  }) => (
    <span data-size={size}>
      entity-icon:{src ?? 'none'}:{initialsName}
    </span>
  ),
}));

const prompt: PublishDependency = {
  id: 'prompts/b/Support/Greeting',
  name: 'Greeting',
  type: PublishDependencyType.Prompt,
  location: 'Support',
};
const toolset: PublishDependency = {
  id: 'toolsets/b/Search__1.0.0',
  name: 'Search',
  version: '1.0.0',
  type: PublishDependencyType.Toolset,
  location: '',
};

const skill: PublishDependency = {
  id: 'skills/b/Docs__1.0.0',
  name: 'Docs',
  version: '1.0.0',
  type: PublishDependencyType.Skill,
  location: 'Team',
};

const getRowOf = (name: string): HTMLElement =>
  // eslint-disable-next-line testing-library/no-node-access -- a row has no accessible name of its own
  screen.getByText(name).closest('li') as HTMLElement;

const getSkeletonCircles = (): HTMLElement[] =>
  // eslint-disable-next-line testing-library/no-node-access -- the skeleton is aria-hidden by design
  Array.from(document.querySelectorAll<HTMLElement>('.rounded-full'));

describe('PublishDependenciesList', () => {
  it('lists each dependency with its name, type and location', () => {
    render(<PublishDependenciesList dependencies={[prompt, toolset]} />);

    const rows = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Greeting')).toBeTruthy();
    expect(within(rows[0]).getByText('Prompt · Support')).toBeTruthy();
  });

  it('shows the version next to a versioned dependency', () => {
    render(<PublishDependenciesList dependencies={[toolset]} />);

    expect(screen.getByText('1.0.0')).toBeTruthy();
    expect(screen.getByText('Search')).toBeTruthy();
  });

  it('shows only the type for a dependency at the bucket root', () => {
    render(<PublishDependenciesList dependencies={[toolset]} />);

    expect(screen.getByText('Toolset')).toBeTruthy();
  });

  it('names the section by its heading and warns about the consequence', () => {
    render(<PublishDependenciesList dependencies={[prompt]} />);

    const section = screen.getByRole('region', {
      name: 'Private dependencies',
    });
    expect(section.className).toContain(PUBLISH_PANEL_CLASS.dependencies);
    expect(
      within(section).getByText(/depends on personal private resources/),
    ).toBeTruthy();
  });

  it('shows host-supplied labels instead of the English defaults', () => {
    render(
      <PublishDependenciesList
        dependencies={[prompt]}
        labels={{
          title: 'Приватные зависимости',
          typeLabels: { [PublishDependencyType.Prompt]: 'Промпт' },
        }}
      />,
    );

    expect(
      screen.getByRole('region', { name: 'Приватные зависимости' }),
    ).toBeTruthy();
    expect(screen.getByText('Промпт · Support')).toBeTruthy();
    expect(screen.queryByText('Private dependencies')).toBeNull();
  });

  it('renders no heading, notification or list for an empty list', () => {
    render(<PublishDependenciesList dependencies={[]} />);

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('announces the count through the same live region when the list appears', () => {
    const { rerender } = render(<PublishDependenciesList dependencies={[]} />);
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');

    rerender(<PublishDependenciesList dependencies={[prompt, toolset]} />);

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('2 dependencies are not public yet');
  });

  it('uses the host announcement text', () => {
    render(
      <PublishDependenciesList
        dependencies={[prompt]}
        labels={{ getAnnouncement: (count) => `Not public: ${count}` }}
      />,
    );

    expect(screen.getByRole('status').textContent).toBe('Not public: 1');
  });

  describe('icons', () => {
    it("shows the entity's own icon for an application or toolset that has one", () => {
      render(
        <PublishDependenciesList
          dependencies={[{ ...toolset, iconUrl: '/icons/search.png' }]}
        />,
      );

      expect(
        screen.getByText('entity-icon:/icons/search.png:Search'),
      ).toBeTruthy();
    });

    it("falls back to the name's initials when the entity has no icon", () => {
      render(<PublishDependenciesList dependencies={[prompt]} />);

      expect(screen.getByText('entity-icon:none:Greeting')).toBeTruthy();
    });

    it('shows a file-type icon for a file, picked from its name', () => {
      render(
        <PublishDependenciesList
          dependencies={[
            {
              id: 'files/other/docs/report.pdf',
              name: 'report.pdf',
              type: PublishDependencyType.File,
              location: 'docs',
            },
          ]}
        />,
      );

      expect(screen.getByText('file-icon:file:report.pdf')).toBeTruthy();
      expect(screen.queryByText(/entity-icon/)).toBeNull();
    });

    it('shows the folder icon for a folder attachment', () => {
      render(
        <PublishDependenciesList
          dependencies={[
            {
              id: 'files/other/docs/',
              name: 'docs',
              type: PublishDependencyType.File,
              isFolder: true,
              location: '',
            },
          ]}
        />,
      );

      expect(screen.getByText('file-icon:folder:docs')).toBeTruthy();
    });
  });

  describe('appearance', () => {
    it('is a warning with the default texts when the host passes nothing', () => {
      render(<PublishDependenciesList dependencies={[prompt]} />);

      expect(screen.getByRole('note').dataset.variant).toBe('warning');
      expect(
        screen.getByRole('heading', { name: 'Private dependencies' }),
      ).toBeTruthy();
    });

    it('shows a plain caption and no notification for Published', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt]}
          labels={{
            title: 'Dependencies',
            description: 'Published with the application.',
            appearance: PublishDependenciesAppearance.Published,
          }}
        />,
      );

      expect(screen.queryByRole('note')).toBeNull();
      expect(screen.getByText('Published with the application.')).toBeTruthy();
      expect(
        screen.getByRole('heading', { name: 'Dependencies' }),
      ).toBeTruthy();
    });

    it('puts the type label above the name for Published', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt]}
          labels={{ appearance: PublishDependenciesAppearance.Published }}
        />,
      );

      const row = within(screen.getByRole('list')).getByRole('listitem');
      const label = within(row).getByText('Prompt');
      const names = within(row).getAllByText(prompt.name);
      const name = names[names.length - 1];
      expect(
        label.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('keeps the location beside the type label for Published', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt]}
          labels={{ appearance: PublishDependenciesAppearance.Published }}
        />,
      );

      expect(screen.getByText('· Support')).toBeTruthy();
    });

    it('lists every dependency for Published', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt, toolset]}
          labels={{ appearance: PublishDependenciesAppearance.Published }}
        />,
      );

      expect(
        within(screen.getByRole('list')).getAllByRole('listitem'),
      ).toHaveLength(2);
    });
  });
});

const publishedLabels = { appearance: PublishDependenciesAppearance.Published };

const file: PublishDependency = {
  id: 'files/b/docs/report.pdf',
  name: 'report.pdf',
  type: PublishDependencyType.File,
  location: 'docs',
};

describe('PublishDependenciesList — density', () => {
  const getRow = () => within(screen.getByRole('list')).getByRole('listitem');

  describe('Default', () => {
    it('keeps the Warning typography, padding and 32px icon', () => {
      render(<PublishDependenciesList dependencies={[prompt, file]} />);

      expect(
        screen.getByRole('heading', { name: 'Private dependencies' }).className,
      ).toContain('dial-body-semi-text');
      expect(screen.getByText('Greeting').className).toContain(
        'dial-small-semi-text',
      );
      expect(screen.getByText('Prompt · Support').className).toContain(
        'dial-small-text',
      );
      expect(getRowOf('Greeting').className).toContain('py-2');
      expect(screen.getByText(/entity-icon/).dataset.size).toBe('32');
      expect(screen.getByText(/file-icon/).dataset.size).toBe('24');
    });

    it('keeps the Published typography, padding and 40px icon', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt, file]}
          labels={publishedLabels}
        />,
      );

      expect(screen.getByText('Greeting').className).toContain(
        'dial-body-semi-text',
      );
      expect(getRowOf('Greeting').className).toContain('py-3');
      expect(screen.getByText(/entity-icon/).dataset.size).toBe('40');
      expect(screen.getByText(/file-icon/).dataset.size).toBe('32');
    });

    it('is what an explicit Default density gives', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt]}
          density={PublishDependenciesDensity.Default}
        />,
      );

      expect(screen.getByText('Greeting').className).toContain(
        'dial-small-semi-text',
      );
    });
  });

  describe('Compact', () => {
    it('steps the Warning typography down, tightens the rows and keeps the 32px icon', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt, file]}
          density={PublishDependenciesDensity.Compact}
        />,
      );

      expect(
        screen.getByRole('heading', { name: 'Private dependencies' }).className,
      ).toContain('dial-small-semi-text');
      expect(screen.getByText('Greeting').className).toContain(
        'dial-tiny-semi-text',
      );
      expect(screen.getByText('Prompt · Support').className).toContain(
        'dial-tiny-text',
      );
      expect(getRowOf('Greeting').className).toContain('py-1');
      expect(getRowOf('Greeting').className).not.toContain('py-2');
      expect(screen.getByText(/entity-icon/).dataset.size).toBe('32');
      expect(screen.getByText(/file-icon/).dataset.size).toBe('24');
    });

    it('steps the Published typography down, draws 32px icons and tightens the rows', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt, file]}
          labels={publishedLabels}
          density={PublishDependenciesDensity.Compact}
        />,
      );

      expect(
        screen.getByRole('heading', { name: 'Private dependencies' }).className,
      ).toContain('dial-small-semi-text');
      expect(screen.getByText('Greeting').className).toContain(
        'dial-small-semi-text',
      );
      expect(screen.getByText('· Support').className).toContain(
        'dial-tiny-text',
      );
      expect(screen.getByText('Prompt').className).toContain(
        'dial-tiny-lead-semi-text',
      );
      expect(getRowOf('Greeting').className).toContain('py-1.5');
      expect(getRowOf('Greeting').className).not.toContain('py-3');
      expect(screen.getByText(/entity-icon/).dataset.size).toBe('32');
      expect(screen.getByText(/file-icon/).dataset.size).toBe('24');
    });

    it('lets an explicit typography class win over the density', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt]}
          density={PublishDependenciesDensity.Compact}
          headingClassName="heading-x"
          nameClassName="name-x"
          metaClassName="meta-x"
        />,
      );

      expect(
        screen.getByRole('heading', { name: 'Private dependencies' }).className,
      ).toContain('heading-x');
      expect(screen.getByText('Greeting').className).toContain('name-x');
      expect(screen.getByText('Prompt · Support').className).toContain(
        'meta-x',
      );
      expect(screen.getByText('Greeting').className).not.toContain(
        'dial-tiny-semi-text',
      );
    });

    it('lets explicit caption and type classes win in the Published appearance', () => {
      render(
        <PublishDependenciesList
          dependencies={[prompt]}
          labels={publishedLabels}
          density={PublishDependenciesDensity.Compact}
          captionClassName="caption-x"
          typeClassName="type-x"
        />,
      );

      expect(screen.getByText('Prompt').className).toContain('type-x');
      expect(
        screen.getByText(/depends on personal private resources/).className,
      ).toContain('caption-x');
    });

    it('draws the skeleton rows with the compact icon size and padding', () => {
      vi.useFakeTimers();
      render(
        <PublishDependenciesList
          dependencies={[]}
          isLoading
          labels={publishedLabels}
          density={PublishDependenciesDensity.Compact}
        />,
      );
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      const circles = getSkeletonCircles();
      expect(circles.length).toBeGreaterThan(0);
      for (const circle of circles) {
        expect(circle.style.width).toBe('32px');
        expect(circle.style.height).toBe('32px');
        // eslint-disable-next-line testing-library/no-node-access -- the skeleton row has no role
        expect(circle.parentElement?.className).toContain('py-1.5');
      }
      vi.useRealTimers();
    });

    it('keeps the default skeleton geometry without the compact density', () => {
      vi.useFakeTimers();
      render(
        <PublishDependenciesList
          dependencies={[]}
          isLoading
          labels={publishedLabels}
        />,
      );
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      for (const circle of getSkeletonCircles()) {
        expect(circle.style.width).toBe('40px');
        // eslint-disable-next-line testing-library/no-node-access -- the skeleton row has no role
        expect(circle.parentElement?.className).toContain('py-3');
      }
      vi.useRealTimers();
    });

    it('uses the Warning compact geometry in the skeleton too', () => {
      vi.useFakeTimers();
      render(
        <PublishDependenciesList
          dependencies={[]}
          isLoading
          density={PublishDependenciesDensity.Compact}
        />,
      );
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      for (const circle of getSkeletonCircles()) {
        expect(circle.style.width).toBe('32px');
        // eslint-disable-next-line testing-library/no-node-access -- the skeleton row has no role
        expect(circle.parentElement?.className).toContain('py-1');
      }
      vi.useRealTimers();
    });
  });

  it('keeps the public item class on the rows in the compact density', () => {
    render(
      <PublishDependenciesList
        dependencies={[prompt]}
        density={PublishDependenciesDensity.Compact}
      />,
    );

    expect(getRow().className).toContain(PUBLISH_PANEL_CLASS.dependenciesItem);
  });
});

describe('PublishDependenciesList — scrollable rows', () => {
  it('scrolls only the rows when asked, leaving the heading and the description outside', () => {
    render(
      <PublishDependenciesList dependencies={[prompt]} isListScrollable />,
    );

    const section = screen.getByRole('region', {
      name: 'Private dependencies',
    });
    const list = screen.getByRole('list');
    expect(section.className).toContain('min-h-0');
    expect(list.className).toContain('min-h-0');
    expect(list.className).toContain('overflow-y-auto');
    expect(list.className).toContain('overflow-x-hidden');
    expect(section.className).not.toContain('overflow');
    expect(list.className).toContain(PUBLISH_PANEL_CLASS.dependenciesList);
    expect(
      within(list).queryByRole('heading', { name: 'Private dependencies' }),
    ).toBeNull();
    expect(within(list).queryByRole('note')).toBeNull();
  });

  it('keeps the Published caption outside the scrolling rows', () => {
    render(
      <PublishDependenciesList
        dependencies={[prompt]}
        labels={{ ...publishedLabels, description: 'Granted with the link.' }}
        isListScrollable
      />,
    );

    expect(
      within(screen.getByRole('list')).queryByText('Granted with the link.'),
    ).toBeNull();
    expect(screen.getByText('Granted with the link.')).toBeTruthy();
  });

  it.each([
    ['by default', {}],
    ['when switched off', { isListScrollable: false }],
  ])('adds no scrolling classes %s', (_name, props) => {
    render(<PublishDependenciesList dependencies={[prompt]} {...props} />);

    const section = screen.getByRole('region', {
      name: 'Private dependencies',
    });
    expect(section.className).not.toContain('min-h-0');
    expect(screen.getByRole('list').className).not.toContain('overflow');
    expect(screen.getByRole('list').className).not.toContain('min-h-0');
  });
});

describe('PublishDependenciesList — loading', () => {
  it('draws one busy shimmer region with the heading and announces loading, then the count only after loading ends', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <PublishDependenciesList dependencies={[]} isLoading />,
    );
    const region = screen.getAllByRole('status')[0];
    expect(region.textContent).toBe('');

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    expect(
      screen.getByRole('heading', { name: 'Private dependencies' }),
    ).toBeTruthy();
    expect(screen.getAllByRole('status')[0]).toBe(region);
    expect(region.textContent).toBe('Loading dependencies…');

    rerender(
      <PublishDependenciesList
        dependencies={[
          {
            id: 'a',
            type: PublishDependencyType.Skill,
            name: 'Alpha',
            location: 'Mine',
          },
        ]}
      />,
    );
    vi.useRealTimers();
  });
});

describe('PublishDependenciesList — RTL', () => {
  it('renders under a right-to-left ancestor', () => {
    render(
      <div dir="rtl">
        <PublishDependenciesList dependencies={[skill]} />
      </div>,
    );

    expect(screen.getByRole('list')).toBeTruthy();
    expect(screen.getByText('Docs')).toBeTruthy();
  });

  it('renders the Published appearance under a right-to-left ancestor with no physical-direction class', () => {
    render(
      <div dir="rtl">
        <PublishDependenciesList
          dependencies={[skill]}
          labels={{
            title: 'Dependencies',
            appearance: PublishDependenciesAppearance.Published,
          }}
        />
      </div>,
    );

    const offenders = [
      screen.getByRole('region'),
      screen.getByRole('list'),
      screen.getByRole('listitem'),
    ].filter((element) =>
      PHYSICAL_DIRECTION_CLASS.test(element.getAttribute('class') ?? ''),
    );
    expect(screen.getByRole('heading', { name: 'Dependencies' })).toBeTruthy();
    expect(offenders).toEqual([]);
  });

  it('uses no physical-direction class on the section, heading, list or rows', () => {
    render(<PublishDependenciesList dependencies={[skill]} />);

    const elements = [
      screen.getByRole('region'),
      screen.getByRole('heading'),
      screen.getByRole('list'),
      screen.getByRole('listitem'),
    ];
    const offenders = elements
      .map((element) => element.getAttribute('class') ?? '')
      .filter((className) => PHYSICAL_DIRECTION_CLASS.test(className));
    expect(offenders).toEqual([]);
  });
});
