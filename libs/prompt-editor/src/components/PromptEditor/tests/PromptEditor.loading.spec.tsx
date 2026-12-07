import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PromptEditor } from '../PromptEditor';

/* The editor chunk never arrives here, so the Instructions area keeps its chunk-loading skeleton. */
vi.mock('@epam/ai-dial-ui-kit/editors', () => ({
  LazyMarkdownEditor: () => new Promise(() => undefined),
}));

type Props = ComponentProps<typeof PromptEditor>;

const BASE_PROPS: Props = {
  isEditMode: true,
  onSubmit: () => undefined,
  onCancel: () => undefined,
};

const renderEditor = (props: Partial<Props> = {}) => {
  const view = render(<PromptEditor {...BASE_PROPS} {...props} />);
  const rerenderEditor = (next: Partial<Props>) =>
    view.rerender(<PromptEditor {...BASE_PROPS} {...props} {...next} />);
  return { ...view, rerenderEditor };
};

/* The editor shell renders its actions in the header and again in the mobile bar; jsdom shows both. */
const getFirstButton = (name: string) =>
  screen.getAllByRole('button', { name })[0] as HTMLButtonElement;

/* The kit shimmer marks each loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  document.querySelectorAll('[aria-busy="true"]');

const LOAD_ERROR = "Couldn't load this prompt. Please try again.";

describe('PromptEditor loading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the title, Back and Cancel live and disables Save while the prompt loads', () => {
    const onBack = vi.fn();
    const onCancel = vi.fn();
    renderEditor({ isLoading: true, onBack, onCancel });

    expect(screen.getByRole('heading', { name: 'Edit prompt' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /Name/ })).toBeNull();
    expect(getBusyRegions()).toHaveLength(1);
    expect(getFirstButton('Save').disabled).toBe(true);

    /* `fireEvent`, not `userEvent`: its async wrapper never settles under Vitest fake timers. */
    fireEvent.click(screen.getByRole('button', { name: 'Back to prompts' }));
    fireEvent.click(getFirstButton('Cancel'));

    expect(onBack).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('announces the load after the delay from a region mounted before', () => {
    renderEditor({ isLoading: true, labels: { loadingAriaLabel: 'Lädt' } });
    const regions = screen.getAllByRole('status');
    expect(screen.queryByText('Lädt')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(regions).toContain(screen.getByText('Lädt'));
  });

  it('shows the loaded form once the skeleton has had its minimum time', () => {
    const { rerenderEditor } = renderEditor({ isLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerenderEditor({
      isLoading: false,
      initialValues: { name: 'summarize', description: '', content: '' },
    });

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByRole('textbox', { name: /Name/ })).toBeNull();

    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByDisplayValue('summarize')).toBeTruthy();
    expect(screen.queryByText('Loading prompt')).toBeNull();
    expect(getFirstButton('Save').disabled).toBe(false);
  });

  it('shows the load error only once the skeleton is gone, with Save disabled', () => {
    const { rerenderEditor } = renderEditor({ isLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerenderEditor({ isLoading: false, hasLoadError: true });

    expect(screen.queryByText(LOAD_ERROR)).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText(LOAD_ERROR)).toBeTruthy();
    expect(getFirstButton('Save').disabled).toBe(true);
  });

  it('draws a skeleton of the Instructions editor while its chunk loads', () => {
    renderEditor({ isEditMode: false });
    const regions = screen.getAllByRole('status');

    expect(screen.getByRole('textbox', { name: /Name/ })).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(1);

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(regions).toContain(screen.getByText('Loading prompt editor'));
  });
});
