import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DeploymentSelectorI18nKeys } from '../../../constants/translation-keys';
import { isProjectDeployment } from '../../../utils/deployments';
import CatalogModal from '../CatalogModal';

const { catalogProps } = vi.hoisted(() => ({ catalogProps: vi.fn() }));

vi.mock('../../CatalogView/CatalogView', () => ({
  default: ({
    isSelectorMode,
    onClose,
    onSelect,
    ...props
  }: {
    isSelectorMode?: boolean;
    onClose?: () => void;
    onSelect?: (id: string) => void;
  }) => {
    catalogProps(props);
    return (
      <div>
        <output aria-label="isSelectorMode">{String(!!isSelectorMode)}</output>
        <button type="button" onClick={onClose}>
          close from catalog view
        </button>
        <button type="button" onClick={() => onSelect?.('gpt-4o')}>
          pick from catalog view
        </button>
      </div>
    );
  },
}));

/* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy="true"]'); // eslint-disable-line testing-library/no-node-access

describe('CatalogModal', () => {
  it('shows the catalog results skeleton while the catalog chunk loads', async () => {
    render(<CatalogModal isOpen onClose={vi.fn()} />);

    expect(getBusyRegions()).toHaveLength(1);
    expect(await screen.findByLabelText('isSelectorMode')).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(0);
  });

  it('forwards the deployment restriction through the lazy catalog picker', async () => {
    render(
      <CatalogModal
        isOpen
        onClose={vi.fn()}
        deploymentFilter={isProjectDeployment}
      />,
    );
    await screen.findByLabelText('isSelectorMode');
    expect(catalogProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ deploymentFilter: isProjectDeployment }),
    );
  });

  it('renders nothing when closed', () => {
    render(<CatalogModal isOpen={false} onClose={vi.fn()} />);
    expect(screen.queryByLabelText('isSelectorMode')).toBeNull();
  });

  it('shows the modal title when open', async () => {
    render(<CatalogModal isOpen onClose={vi.fn()} />);
    expect(
      await screen.findByText(DeploymentSelectorI18nKeys.Title),
    ).toBeTruthy();
  });

  it('renders CatalogView in picker mode when open', async () => {
    render(<CatalogModal isOpen onClose={vi.fn()} />);
    expect((await screen.findByLabelText('isSelectorMode')).textContent).toBe(
      'true',
    );
  });

  it('closes when CatalogView selects a card', async () => {
    const user = userEvent.setup({ delay: null });
    const onClose = vi.fn();
    render(<CatalogModal isOpen onClose={onClose} />);

    await user.click(
      await screen.findByRole('button', { name: 'close from catalog view' }),
    );

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('forwards onSelect to CatalogView when supplied', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelect = vi.fn();
    render(<CatalogModal isOpen onClose={vi.fn()} onSelect={onSelect} />);

    await user.click(
      await screen.findByRole('button', { name: 'pick from catalog view' }),
    );

    expect(onSelect).toHaveBeenCalledWith('gpt-4o');
  });
});
