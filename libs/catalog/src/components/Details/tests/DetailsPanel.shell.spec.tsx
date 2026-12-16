import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeItem, renderPanel } from './details-panel-fixtures';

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

describe('DetailsPanel — header favorite star', () => {
  it('renders the star toggle in the header by default', () => {
    renderPanel();
    expect(screen.getByText('Star')).toBeTruthy();
  });

  it('hides the star toggle when isFavoriteVisible returns false for the item', () => {
    renderPanel({ isFavoriteVisible: () => false });
    expect(screen.queryByText('Star')).toBeNull();
  });

  it('renders the star toggle when isFavoriteVisible returns true', () => {
    renderPanel({ isFavoriteVisible: () => true });
    expect(screen.getByText('Star')).toBeTruthy();
  });
});

describe('DetailsPanel — favourite visibility', () => {
  it('renders the star control for every entity type, prompts included', () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Prompt }) });

    expect(screen.getByText('Star')).toBeTruthy();
  });
});

describe('DetailsPanel', () => {
  it('marks the drawer with its public class', () => {
    renderPanel();

    const dialog = screen.getByRole('dialog');
    // The public class is a styling contract; no Testing Library query reaches it.
    // eslint-disable-next-line testing-library/no-node-access
    expect(dialog.closest('.dial-catalog-details-panel')).not.toBeNull();
  });

  it('renders the details content by default', () => {
    renderPanel();
    expect(screen.getByRole('tablist')).toBeTruthy();
    expect(screen.queryByText('Publish panel')).toBeNull();
  });

  it('shows the Star toggle and hides the back button by default', () => {
    renderPanel();
    expect(screen.getByText('Star')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });
});

describe('DetailsPanel — host slots', () => {
  it('passes renderDetailsIdentity on to the header', () => {
    renderPanel({
      renderDetailsIdentity: ({ item: shown }) => (
        <span>Identity of {shown.name}</span>
      ),
    });

    expect(screen.getByText('Identity of GPT-4o')).toBeTruthy();
  });

  it('renders the About footer slot inside the About tab', () => {
    renderPanel({
      item: makeItem({ description: 'A capable model' }),
      renderAboutFooter: ({ item: shown }) => (
        <span>Footer of {shown.name}</span>
      ),
    });

    expect(screen.getByText('Footer of Claude')).toBeTruthy();
  });

  it('does not show the empty state for a bare item whose About footer renders something', () => {
    renderPanel({
      item: makeItem({ description: '', topics: [] }),
      renderAboutFooter: () => <span>Capabilities</span>,
    });

    expect(screen.getByText('Capabilities')).toBeTruthy();
    expect(screen.queryByText('No data')).toBeNull();
  });

  it('shows the empty state for a bare item whose About footer renders nothing', () => {
    renderPanel({
      item: makeItem({ description: '', topics: [] }),
      renderAboutFooter: () => null,
    });

    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('does not call the About footer slot for another tab', async () => {
    const renderAboutFooter = vi.fn(() => <span>Capabilities</span>);
    renderPanel({
      item: makeItem({
        description: 'A capable model',
        details: { overview: { sections: [] } },
      }),
      renderAboutFooter,
    });
    renderAboutFooter.mockClear();

    await userEvent.click(screen.getByRole('button', { name: 'Overview' }));

    expect(renderAboutFooter).not.toHaveBeenCalled();
  });
});
