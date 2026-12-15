import { describe, expect, it } from 'vitest';
import { ApiEndpoints } from '../../server-api/base';
import {
  MAX_ACCOUNT_MENU_ENTRIES,
  toAccountMenuSections,
} from '../account-menu';

const ORIGIN = 'https://chat.example.com';

const withMenu = (accountMenu: unknown, version: unknown = 1) => ({
  launchpad: { version, accountMenu },
});

describe('toAccountMenuSections', () => {
  it('returns nothing for a value that is not a version 1 launchpad object', () => {
    expect(toAccountMenuSections(undefined, ORIGIN)).toEqual([]);
    expect(toAccountMenuSections({ launchpad: 'x' }, ORIGIN)).toEqual([]);
    expect(
      toAccountMenuSections(
        withMenu(
          { applications: [{ label: 'A', href: 'https://a.test/' }] },
          2,
        ),
        ORIGIN,
      ),
    ).toEqual([]);
    expect(
      toAccountMenuSections({ launchpad: { version: 1 } }, ORIGIN),
    ).toEqual([]);
  });

  it('builds applications then resources with positional ids', () => {
    const sections = toAccountMenuSections(
      withMenu({
        resources: [
          { label: 'Docs', href: 'https://docs.test/', icon: 'book' },
        ],
        applications: [
          {
            label: ' Garden ',
            href: 'https://garden.test/',
            icon: 'dial-model-garden',
            opensInNewTab: true,
          },
        ],
      }),
      ORIGIN,
    );

    expect(sections).toEqual([
      {
        id: 'applications',
        items: [
          {
            id: 'applications-0',
            label: 'Garden',
            href: 'https://garden.test/',
            iconKey: 'dial-model-garden',
            opensInNewTab: true,
          },
        ],
      },
      {
        id: 'resources',
        items: [
          {
            id: 'resources-0',
            label: 'Docs',
            href: 'https://docs.test/',
            iconKey: 'book',
            opensInNewTab: true,
          },
        ],
      },
    ]);
  });

  it('opens an application in the same tab unless told otherwise', () => {
    const [section] = toAccountMenuSections(
      withMenu({
        applications: [
          { label: 'A', href: 'https://a.test/' },
          { label: 'B', href: 'https://b.test/', opensInNewTab: 'yes' },
        ],
      }),
      ORIGIN,
    );

    expect(section.items).toHaveLength(1);
    expect(section.items[0].opensInNewTab).toBe(false);
  });

  it('drops entries with a bad label or URL, a page, or the own origin', () => {
    const sections = toAccountMenuSections(
      withMenu({
        applications: [
          { label: ' ', href: 'https://a.test/' },
          { label: 'Script', href: 'javascript:alert(1)' },
          { label: 'Plain http', href: 'http://a.test/' },
          { label: 'Credentials', href: 'https://u:p@a.test/' },
          { label: 'Self', href: `${ORIGIN}/somewhere` },
          'not an entry',
          { label: 'Local', href: 'http://localhost:3000/' },
        ],
        resources: [{ label: 'Page', page: 'help', href: 'https://a.test/' }],
      }),
      ORIGIN,
    );

    expect(sections).toHaveLength(1);
    expect(sections[0].items.map(({ label }) => label)).toEqual(['Local']);
  });

  it('keeps the first valid entries up to the limit', () => {
    const applications = Array.from(
      { length: MAX_ACCOUNT_MENU_ENTRIES + 5 },
      (_, index) => ({
        label: `App ${index}`,
        href: `https://a${index}.test/`,
      }),
    );
    const [section] = toAccountMenuSections(withMenu({ applications }), ORIGIN);

    expect(section.items).toHaveLength(MAX_ACCOUNT_MENU_ENTRIES);
  });

  it('resolves a themes-service file name and an absolute icon URL', () => {
    const [section] = toAccountMenuSections(
      withMenu({
        resources: [
          { label: 'File', href: 'https://a.test/', icon: 'support.svg' },
          {
            label: 'Url',
            href: 'https://b.test/',
            icon: 'https://cdn.test/i.png',
          },
          { label: 'Bad', href: 'https://c.test/', icon: 'javascript:x' },
        ],
      }),
      ORIGIN,
    );

    expect(
      section.items.map(({ iconKey, iconUrl }) => ({ iconKey, iconUrl })),
    ).toEqual([
      {
        iconKey: undefined,
        iconUrl: `${ApiEndpoints.THEME_ICON}?iconName=support.svg`,
      },
      { iconKey: undefined, iconUrl: 'https://cdn.test/i.png' },
      { iconKey: undefined, iconUrl: undefined },
    ]);
  });

  it('leaves out a list without a valid entry', () => {
    expect(
      toAccountMenuSections(
        withMenu({ applications: [], resources: [{ label: '' }] }),
        ORIGIN,
      ),
    ).toEqual([]);
  });
});
