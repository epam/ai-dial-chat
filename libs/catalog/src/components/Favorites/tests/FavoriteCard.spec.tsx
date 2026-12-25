import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CATALOG_CLASS } from '../../../constants/public-class-names';
import type { CatalogItem } from '../../../models/catalog-item';
import {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../types/toolset-auth';
import { FavoriteCard } from '../FavoriteCard';

const makeItem = (overrides: Partial<CatalogItem> = {}): CatalogItem => ({
  id: '1',
  type: CatalogEntityType.Model,
  name: 'Claude',
  version: '1.0',
  description: 'desc',
  topics: [],
  folder: [],
  lastUsed: '',
  ...overrides,
});

describe('FavoriteCard — selected state', () => {
  it('does not show a selected border or checkmark by default', () => {
    render(<FavoriteCard item={makeItem()} />);

    const card = screen.getByLabelText('Claude');
    expect(card.className).toContain('border-transparent');
    expect(card.className).not.toContain('selectedCard');
    /*
     * Checkmark icon is aria-hidden with no accessible role, so no semantic query can find it.
     * Scope to direct children — the star button's icon is aria-hidden too.
     */
    // eslint-disable-next-line testing-library/no-node-access
    expect(card.querySelector(':scope > svg[aria-hidden]')).toBeNull();
  });

  it('marks a selected card with the selected border only, without a checkmark', () => {
    render(<FavoriteCard item={makeItem()} isSelected />);

    const card = screen.getByLabelText('Claude');
    expect(card.className).toContain('selectedCard');
    // eslint-disable-next-line testing-library/no-node-access
    expect(card.querySelector(':scope > svg[aria-hidden]')).toBeNull();
  });
});

describe('FavoriteCard — favorite visibility', () => {
  it('renders the star button by default for a favorited item', () => {
    render(<FavoriteCard item={makeItem()} />);

    expect(
      screen.getByRole('button', { name: 'Remove from favorites' }),
    ).toBeTruthy();
  });

  it('hides the star button and keeps the item non-favoritable when isFavoriteVisible returns false', () => {
    render(
      <FavoriteCard
        item={makeItem()}
        isFavoriteVisible={() => false}
        onToggle={vi.fn()}
      />,
    );

    expect(
      screen.queryByRole('button', { name: 'Remove from favorites' }),
    ).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Add to favorites' }),
    ).toBeNull();
  });

  it('renders the star button when isFavoriteVisible returns true', () => {
    render(<FavoriteCard item={makeItem()} isFavoriteVisible={() => true} />);

    expect(
      screen.getByRole('button', { name: 'Remove from favorites' }),
    ).toBeTruthy();
  });
});

describe('FavoriteCard — name and version', () => {
  it('keeps the name on its own row, with the version and star on the row below', () => {
    render(
      <FavoriteCard
        item={makeItem({
          name: 'Anthropic Claude 3.5 Sonnet',
          version: 'V2',
        })}
      />,
    );

    const name = screen.getByText('Anthropic Claude 3.5 Sonnet');
    expect(name.textContent).not.toContain('V2');

    /*
     * The version and star share the meta row below the name. DOM traversal
     * is the only way to assert which row each sits on.
     */
    // eslint-disable-next-line testing-library/no-node-access
    const metaRow = screen.getByText('V2').parentElement as HTMLElement;
    expect(
      within(metaRow).getByRole('button', { name: 'Remove from favorites' }),
    ).toBeTruthy();
  });

  it('does not render the last-used time', () => {
    render(<FavoriteCard item={makeItem({ lastUsed: '2 days ago' })} />);

    expect(screen.queryByText('2 days ago')).toBeNull();
  });

  it('shows the entity type above the name', () => {
    render(<FavoriteCard item={makeItem({ type: CatalogEntityType.Agent })} />);

    expect(screen.getByText(CatalogEntityType.Agent)).toBeTruthy();
  });
});

describe('FavoriteCard — credentials badge', () => {
  it('shows the logged-out warning icon for a signed-out API_KEY toolset', () => {
    render(
      <FavoriteCard
        item={makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.ApiKey,
            userStatus: CredentialStatus.SignedOut,
            globalStatus: CredentialStatus.SignedOut,
          },
        })}
        credentialsBadgeLoggedOutLabel="Authorize to use this toolset."
      />,
    );

    expect(
      screen.getByRole('img', { name: 'Authorize to use this toolset.' }),
    ).toBeTruthy();
  });

  it('shows the logged-out warning icon for a signed-out OAUTH toolset', () => {
    render(
      <FavoriteCard
        item={makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            userStatus: CredentialStatus.SignedOut,
            globalStatus: CredentialStatus.SignedOut,
          },
        })}
        credentialsBadgeLoggedOutLabel="Authorize to use this toolset."
      />,
    );

    expect(
      screen.getByRole('img', { name: 'Authorize to use this toolset.' }),
    ).toBeTruthy();
  });

  it('shows no warning icon when signed in', () => {
    render(
      <FavoriteCard
        item={makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            userStatus: CredentialStatus.SignedIn,
            globalStatus: CredentialStatus.SignedOut,
          },
        })}
        credentialsBadgeLoggedOutLabel="Authorize to use this toolset."
      />,
    );

    expect(
      screen.queryByRole('img', { name: 'Authorize to use this toolset.' }),
    ).toBeNull();
  });

  it('shows no warning icon for authenticationType NONE', () => {
    render(
      <FavoriteCard
        item={makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.None,
          },
        })}
        credentialsBadgeLoggedOutLabel="Authorize to use this toolset."
      />,
    );

    expect(
      screen.queryByRole('img', { name: 'Authorize to use this toolset.' }),
    ).toBeNull();
  });
});

describe('FavoriteCard — public class names', () => {
  it('stamps the card in every state', () => {
    const { rerender } = render(<FavoriteCard item={makeItem()} />);
    expect(screen.getByLabelText('Claude').classList).toContain(
      CATALOG_CLASS.favoriteCard,
    );

    rerender(<FavoriteCard item={makeItem()} isSelected />);
    expect(screen.getByLabelText('Claude').classList).toContain(
      CATALOG_CLASS.favoriteCard,
    );
  });
});

describe('FavoriteCard — keyboard activation', () => {
  it('keeps the article unroled and opens the item from its native button', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const item = makeItem();
    render(<FavoriteCard item={item} onClick={onClick} />);

    // An `<article>` may not take `role="button"` (axe aria-allowed-role).
    const card = screen.getByLabelText('Claude');
    expect(card.getAttribute('role')).toBeNull();

    // The card button is the first tab stop; Space on it opens the item.
    await user.tab();
    await user.keyboard(' ');

    expect(onClick).toHaveBeenCalledWith(item);
  });
});
