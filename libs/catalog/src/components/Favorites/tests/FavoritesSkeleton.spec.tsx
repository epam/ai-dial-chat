import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CATALOG_CLASS } from '../../../constants/public-class-names';
import { FavoritesSkeleton } from '../FavoritesSkeleton';

vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-shared')>();
  return { ...actual, useIsMobile: () => false };
});

describe('FavoritesSkeleton', () => {
  it('marks its section with the strip public class', () => {
    render(<FavoritesSkeleton title="Your Favorites" />);

    const heading = screen.getByText('Your Favorites');
    // The skeleton's <section> has no accessible name, so no query returns it.
    // eslint-disable-next-line testing-library/no-node-access
    const section = heading.closest('section');
    expect(section?.classList).toContain(CATALOG_CLASS.favorites);
  });
});
