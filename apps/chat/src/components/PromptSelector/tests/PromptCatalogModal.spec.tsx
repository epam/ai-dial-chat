import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PromptCatalogModal from '../PromptCatalogModal';

vi.mock('../../CatalogView/CatalogView', () => ({
  default: ({ isSelectorMode }: { isSelectorMode?: boolean }) => (
    <output aria-label="isSelectorMode">{String(!!isSelectorMode)}</output>
  ),
}));

/* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy="true"]'); // eslint-disable-line testing-library/no-node-access

describe('PromptCatalogModal', () => {
  it('shows the catalog results skeleton while the catalog chunk loads', async () => {
    render(<PromptCatalogModal isOpen onClose={vi.fn()} onSelect={vi.fn()} />);

    expect(getBusyRegions()).toHaveLength(1);
    expect((await screen.findByLabelText('isSelectorMode')).textContent).toBe(
      'true',
    );
    expect(getBusyRegions()).toHaveLength(0);
  });
});
