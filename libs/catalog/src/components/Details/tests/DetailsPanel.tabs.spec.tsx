import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DetailsPanel } from '../DetailsPanel';
import { makeItem, renderPanel } from './details-panel-fixtures';

/* jsdom has no layout; report every table as wider than its scroll container
 * so `MarkdownTable` exposes its labelled scroll region. */
const mockOverflowingTables = () => {
  vi.spyOn(HTMLDivElement.prototype, 'scrollWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLDivElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    right: 200,
  } as DOMRect);
  vi.spyOn(HTMLTableElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { left: 0, right: 400 } as DOMRect,
  );
};

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockUiKit(importOriginal),
);
vi.mock('@tabler/icons-react', async () =>
  (await import('./details-panel-mocks')).mockTablerIcons(),
);
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockChatShared(importOriginal),
);
vi.mock('../../StarToggleButton/StarToggleButton', async () =>
  (await import('./details-panel-mocks')).mockStarToggleButton(),
);
vi.mock('../Header/Header', async () =>
  (await import('./details-panel-mocks')).mockHeader(),
);
vi.mock('../Credentials/CredentialsBanner/CredentialsBanner', async () =>
  (await import('./details-panel-mocks')).mockCredentialsBanner(),
);
vi.mock(
  '../Credentials/CredentialsManagementPanel/CredentialsManagementPanel',
  async () =>
    (await import('./details-panel-mocks')).mockCredentialsManagementPanel(),
);
vi.mock('../TabsContent/About', async () =>
  (await import('./details-panel-mocks')).mockAboutTab(),
);
vi.mock('../TabsContent/Overview', async () =>
  (await import('./details-panel-mocks')).mockOverview(),
);
vi.mock('../TabsContent/Pricing', async () =>
  (await import('./details-panel-mocks')).mockPricing(),
);
vi.mock('../TabsContent/Limits/Limits', async () =>
  (await import('./details-panel-mocks')).mockLimitsTab(),
);
vi.mock('../TabsContent/Tools/Tools', async () =>
  (await import('./details-panel-mocks')).mockTools(),
);
vi.mock('../ApiDetails', async () =>
  (await import('./details-panel-mocks')).mockApiDetails(),
);
vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) =>
  (await import('./details-panel-mocks')).mockPublishPanel(importOriginal),
);

describe('DetailsPanel — Content tab', () => {
  const promptOverview = {
    sections: [
      { title: 'Prompt', specs: [{ label: 'Folder', value: 'Work' }] },
    ],
  };

  it('gives a prompt exactly two tabs — Details then Overview, never About', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: 'Summarize:' },
          overview: promptOverview,
        },
      }),
    });

    const tabLabels = within(screen.getByRole('tablist'))
      .getAllByRole('button')
      .map((tab) => tab.textContent);
    expect(tabLabels).toEqual(['Details', 'Overview']);
  });

  /* Without this the stylesheet reads a variable nothing ever sets, so the host override is silently inert. */
  it('sets the placeholder colour variable on the panel root from styles.colors.variableText', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: { promptContent: { content: 'Hi {{name}}' } },
      }),
      styles: { colors: { variableText: '#3730b7' } },
    });

    const panel = screen.getByRole('dialog');
    expect(panel.style.getPropertyValue('--cat-details-variable-text')).toBe(
      '#3730b7',
    );
  });

  it.each([
    CatalogEntityType.Model,
    CatalogEntityType.Agent,
    CatalogEntityType.Toolset,
  ])('keeps the About tab first for %s', (type) => {
    renderPanel({
      item: makeItem({ type, description: 'A description' }),
    });

    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('About');
  });

  it('gives a skill exactly two tabs — Details then Overview, never About', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: {
          promptContent: { content: '# Revenue skill' },
          overview: promptOverview,
        },
      }),
    });

    const tabLabels = within(screen.getByRole('tablist'))
      .getAllByRole('button')
      .map((tab) => tab.textContent);
    expect(tabLabels).toEqual(['Details', 'Overview']);
  });

  it('keeps the Details tab first and active for a skill whose manifest has not arrived', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: { overview: promptOverview },
      }),
    });

    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('Details');
    /* Overview shows only as a tab button, so Details is still the active tab. */
    expect(screen.getAllByText('Overview')).toHaveLength(1);
  });

  it('renders the skill manifest in the Content tab by default', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: {
          promptContent: { content: '# Revenue skill' },
          overview: promptOverview,
        },
      }),
    });

    expect(screen.getByRole('heading', { name: 'Revenue skill' })).toBeTruthy();
  });

  it('opens on the Details tab, not Overview', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: 'Summarize:' },
          overview: promptOverview,
        },
      }),
    });

    /*
     * The body renders, and "Overview" appears once — as its tab button only,
     * not as the mocked Overview panel — so Details is the active tab.
     */
    expect(screen.getByText('Summarize:')).toBeTruthy();
    expect(screen.getAllByText('Overview')).toHaveLength(1);
    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('Details');
  });

  it('renders the prompt body in the Content tab by default', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: 'Summarize:' },
          overview: promptOverview,
        },
      }),
    });

    expect(screen.getByText('Summarize:')).toBeTruthy();
  });

  it('keeps the Details tab first and active for a prompt whose body has not arrived', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: { overview: promptOverview },
      }),
    });

    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('Details');
    /* Overview shows only as a tab button, so Details is still the active tab. */
    expect(screen.getAllByText('Overview')).toHaveLength(1);
  });

  it('prefers the fetched promptContent description over the item description', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: 'stale list description',
        details: {
          promptContent: {
            content: '# Body',
            description: 'Finds and cites sources',
          },
        },
      }),
    });

    expect(screen.getByText('Finds and cites sources')).toBeTruthy();
    expect(screen.queryByText('stale list description')).toBeNull();
  });

  it('falls back to the item description when promptContent carries none', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        description: 'A prompt summary',
        details: { promptContent: { content: 'Summarize:' } },
      }),
    });

    expect(screen.getByText('A prompt summary')).toBeTruthy();
  });
});

describe('DetailsPanel', () => {
  it('shows the Limits tab when limits data is available', async () => {
    renderPanel({
      item: makeItem({
        details: {
          limits: {
            groups: [
              {
                label: 'Token limits',
                rows: [{ label: 'Tokens per day', used: 12, total: 20 }],
              },
            ],
          },
        },
      }),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Limits' }));

    expect(screen.getByText('Limits content')).toBeTruthy();
  });

  it('labels the resource/endpoint tab "Connect" when API details are available', async () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
        },
      }),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(screen.getByText('Api')).toBeTruthy();
  });

  it('forwards apiEndpointSectionLabel to the Connect tab content', async () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
        },
      }),
      texts: { apiEndpointSectionLabel: 'Endpoints' },
    });

    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(screen.getByText('Api:Endpoints')).toBeTruthy();
  });

  it('uses tabConnectLabel to override the Connect tab label', () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
        },
      }),
      texts: { tabConnectLabel: 'Endpoint' },
    });

    expect(screen.getByRole('button', { name: 'Endpoint' })).toBeTruthy();
  });

  it('hides the Connect tab when the item has no API details', () => {
    renderPanel();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('hides the Connect tab when the api data is only a resource identifier, as for a model with no endpoints', () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { modelId: 'gpt-4o' } },
        },
      }),
    });

    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('shows the Connect tab when the api data carries a multi-endpoint list, as for a model', async () => {
    renderPanel({
      item: makeItem({
        details: {
          api: {
            resource: { modelId: 'gpt-4o' },
            endpoints: [
              { label: 'Azure OpenAI Endpoint', url: 'https://azure.example' },
            ],
          },
        },
      }),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(screen.getByText('Api')).toBeTruthy();
  });

  it('keeps Connect available when Anthropic Messages is the only model endpoint', async () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Model,
        details: {
          api: {
            resource: { modelId: 'messages-only' },
            endpoints: [
              {
                label: 'Anthropic Messages',
                url: 'https://core/anthropic/v1/messages',
              },
            ],
          },
        },
      }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.getByText('Api')).toBeTruthy();
  });

  it('shows a loading placeholder next to the tab row when isDetailsLoading is true', () => {
    render(
      <DetailsPanel
        item={makeItem()}
        isOpen
        isDetailsLoading
        onClose={vi.fn()}
      />,
    );
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent === 'Loading details'),
    ).toBe(true);
  });

  it('does not show a loading placeholder when isDetailsLoading is false', () => {
    render(
      <DetailsPanel
        item={makeItem()}
        isOpen
        isDetailsLoading={false}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('uses a custom detailsLoadingAriaLabel', () => {
    render(
      <DetailsPanel
        item={makeItem()}
        isOpen
        isDetailsLoading
        onClose={vi.fn()}
        texts={{ detailsLoadingAriaLabel: 'Fetching details' }}
      />,
    );
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent === 'Fetching details'),
    ).toBe(true);
  });

  it('renders the description on the About tab, not in the summary section', () => {
    render(
      <DetailsPanel
        item={makeItem({
          description: 'A capable model',
          details: { overview: { sections: [] } },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    expect(screen.getAllByText('about content')).toHaveLength(1);
  });

  it('includes About as the first tab, ahead of the other available tabs', () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: { overview: { sections: [] } },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('AboutOverview');
  });

  it('always includes the About tab even when no other tabs are available', () => {
    render(<DetailsPanel item={makeItem()} isOpen onClose={vi.fn()} />);

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('About');
  });

  it('places Connect last even when a Tools tab is also available', () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: {
            tools: { tools: [] },
            api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
          },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('AboutToolsConnect');
  });

  it('passes the host-supplied Tools search and count texts to the Tools tab', async () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: { tools: { tools: [{ name: 'notion-fetch' }] } },
        })}
        texts={{
          toolsSearchPlaceholder: 'Rechercher',
          toolsCountLabel: (count) => `${count} outil`,
        }}
        isOpen
        onClose={vi.fn()}
      />,
    );

    await userEvent.click(
      within(screen.getByRole('tablist')).getByRole('button', {
        name: 'Tools',
      }),
    );

    const toolsTab = screen.getByTestId('tools-tab');
    expect(toolsTab.dataset.searchPlaceholder).toBe('Rechercher');
    expect(toolsTab.dataset.toolCount).toBe('1 outil');
  });

  it('places Connect last among every other available tab', () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: {
            overview: { sections: [] },
            pricing: {},
            limits: { groups: [] },
            api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
          },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('AboutOverviewPricingLimitsConnect');
  });
});

describe('DetailsPanel — markdown code-block labels', () => {
  it('names the Details tab code-block buttons with the texts code labels', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: '```ts\nconst a = 1;\n```' },
        },
      }),
      texts: {
        copyCodeAriaLabel: 'Kopieren',
        downloadCodeAriaLabel: 'Herunterladen',
      },
    });

    expect(screen.getByRole('button', { name: 'Kopieren' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Herunterladen' })).toBeTruthy();
  });
});

describe('DetailsPanel — markdown table label', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names an overflowing Details tab table scroll region with the texts label', () => {
    mockOverflowingTables();
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: '| a | b |\n| - | - |\n| 1 | 2 |' },
        },
      }),
      texts: { tableScrollRegionAriaLabel: 'Scrollbare Tabelle' },
    });

    expect(
      screen.getByRole('region', { name: 'Scrollbare Tabelle' }),
    ).toBeTruthy();
  });
});

describe('DetailsPanel — tab list', () => {
  it('renders the tabs getCatalogDetailsTabs lists for the item, in order', () => {
    const modelWithDetails = makeItem({
      details: {
        overview: { sections: [] },
        pricing: { prices: [] },
        limits: { groups: [] },
      },
    });

    renderPanel({ item: modelWithDetails });

    const tabNames = within(screen.getByRole('tablist'))
      .getAllByRole('button')
      .map((tab) => tab.textContent);
    expect(tabNames).toEqual(['About', 'Overview', 'Pricing', 'Limits']);
  });
});

describe('DetailsPanel — empty tabs', () => {
  it('shows the empty state on an About tab with no description or topics', () => {
    renderPanel({ item: makeItem({ description: '', topics: [] }) });

    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('uses the host emptyTabLabel', () => {
    renderPanel({
      item: makeItem({ description: '', topics: [] }),
      texts: { emptyTabLabel: 'Nothing here' },
    });

    expect(screen.getByText('Nothing here')).toBeTruthy();
  });

  it('renders the description instead of the empty state when there is one', () => {
    renderPanel({ item: makeItem({ description: 'A capable model' }) });

    // AboutTab is mocked in this file as 'about content'.
    expect(screen.getByText('about content')).toBeTruthy();
    expect(screen.queryByText('No data')).toBeNull();
  });
});
