import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntityEditorProps } from '../../../models/entity-editor-props';
import { EntityEditor } from '../EntityEditor';

const BASE_PROPS: EntityEditorProps = {
  title: 'Edit toolset',
  onBack: () => undefined,
  onCancel: () => undefined,
  onSubmit: () => undefined,
  submitLabel: 'Save',
  metadata: <p>metadata fields</p>,
  setup: <p>setup fields</p>,
  labels: { backAriaLabel: 'Back to catalog', loadingLabel: 'Loading toolset' },
};

const renderEditor = (props: Partial<EntityEditorProps> = {}) => {
  const view = render(<EntityEditor {...BASE_PROPS} {...props} />);
  const rerenderEditor = (next: Partial<EntityEditorProps>) =>
    view.rerender(<EntityEditor {...BASE_PROPS} {...props} {...next} />);
  return { ...view, rerenderEditor };
};

/* EditorLayout renders the actions in the header and again in the mobile bar; jsdom shows both. */
const getFirstButton = (name: string) =>
  screen.getAllByRole('button', { name })[0] as HTMLButtonElement;

/* The kit shimmer marks each loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  document.querySelectorAll('[aria-busy="true"]');

describe('EntityEditor loading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the header live and holds the content back while loading', () => {
    renderEditor({ isLoading: true });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Edit toolset' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Metadata' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Setup' }),
    ).toBeTruthy();
    expect(screen.queryByText('metadata fields')).toBeNull();
    expect(screen.queryByText('setup fields')).toBeNull();
    expect(getBusyRegions()).toHaveLength(2);
    expect(getFirstButton('Cancel').disabled).toBe(false);
    expect(getFirstButton('Save').disabled).toBe(true);
  });

  it('announces the load once, after the delay, from a region mounted before', () => {
    renderEditor({ isLoading: true });
    const regions = screen.getAllByRole('status');
    expect(screen.queryByText('Loading toolset')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getAllByText('Loading toolset')).toHaveLength(1);
    expect(regions).toContain(screen.getByText('Loading toolset'));
  });

  it('keeps Back and Cancel working while loading', () => {
    const onBack = vi.fn();
    const onCancel = vi.fn();
    renderEditor({ isLoading: true, onBack, onCancel });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    /* `fireEvent`, not `userEvent`: its async wrapper never settles under Vitest fake timers. */
    fireEvent.click(screen.getByRole('button', { name: 'Back to catalog' }));
    fireEvent.click(getFirstButton('Cancel'));

    expect(onBack).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('holds a drawn skeleton for its minimum duration, then shows the content', () => {
    const { rerenderEditor } = renderEditor({ isLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerenderEditor({ isLoading: false });

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByText('metadata fields')).toBeNull();
    expect(getFirstButton('Save').disabled).toBe(true);

    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText('metadata fields')).toBeTruthy();
    expect(screen.getByText('setup fields')).toBeTruthy();
    expect(screen.queryByText('Loading toolset')).toBeNull();
    expect(getFirstButton('Save').disabled).toBe(false);
  });

  it('shows the content of a fast load without drawing or announcing a skeleton', () => {
    const { rerenderEditor } = renderEditor({ isLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
    rerenderEditor({ isLoading: false });

    expect(screen.getByText('metadata fields')).toBeTruthy();
    expect(screen.queryByText('Loading toolset')).toBeNull();
    expect(getBusyRegions()).toHaveLength(0);
  });

  it('draws the host skeletons in their sections', () => {
    renderEditor({
      isLoading: true,
      metadataSkeleton: <p>metadata placeholder</p>,
      setupSkeleton: <p>setup placeholder</p>,
    });

    expect(screen.getByText('metadata placeholder')).toBeTruthy();
    expect(screen.getByText('setup placeholder')).toBeTruthy();
  });

  it('defaults the announcement to a generic loading label', () => {
    renderEditor({ isLoading: true, labels: undefined });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('Loading')).toBeTruthy();
  });

  it('renders the content at once and no busy region when not loading', () => {
    renderEditor();

    expect(screen.getByText('metadata fields')).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(0);
  });
});
