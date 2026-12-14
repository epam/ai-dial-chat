import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InlinePreviewFrame } from '../InlinePreviewFrame';

const renderFrame = (
  props: Partial<Parameters<typeof InlinePreviewFrame>[0]> = {},
) =>
  render(
    <InlinePreviewFrame
      actions={<button type="button">Expand</button>}
      {...props}
    >
      <p>frame content</p>
    </InlinePreviewFrame>,
  );

describe('InlinePreviewFrame', () => {
  it('renders the title and the content', () => {
    renderFrame({ title: 'My preview' });

    expect(screen.getByText('My preview')).toBeTruthy();
    expect(screen.getByText('frame content')).toBeTruthy();
  });

  it('renders no title for an omitted or blank title', () => {
    const { rerender } = renderFrame();
    // eslint-disable-next-line testing-library/no-node-access -- the title is a bare span; its absence is only visible as a missing sibling of the toolbar
    expect(screen.queryByRole('toolbar')?.previousElementSibling).toBeNull();

    rerender(
      <InlinePreviewFrame title="   " actions={<button>Expand</button>}>
        <p>frame content</p>
      </InlinePreviewFrame>,
    );

    // eslint-disable-next-line testing-library/no-node-access -- see above
    expect(screen.queryByRole('toolbar')?.previousElementSibling).toBeNull();
  });

  it('names the actions toolbar from the label, with an English default', () => {
    const { rerender } = renderFrame();
    expect(screen.getByRole('toolbar', { name: 'Actions' })).toBeTruthy();

    rerender(
      <InlinePreviewFrame labels={{ actionsLabel: 'Widget actions' }}>
        <p>frame content</p>
      </InlinePreviewFrame>,
    );

    expect(
      screen.getByRole('toolbar', { name: 'Widget actions' }),
    ).toBeTruthy();
  });

  it('renders the caller-supplied actions inside the toolbar', () => {
    renderFrame();

    expect(screen.getByRole('button', { name: 'Expand' })).toBeTruthy();
  });

  it('replaces the content with the opened-in-canvas message and keeps the actions', () => {
    renderFrame({
      isOpenedInCanvas: true,
      labels: { openedInCanvasLabel: 'Open in the canvas' },
    });

    expect(screen.queryByText('frame content')).toBeNull();
    expect(screen.getAllByText('Open in the canvas')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Expand' })).toBeTruthy();
  });

  it('shows the error message with its English default and keeps the content slot', () => {
    renderFrame({ isError: true });

    expect(screen.getAllByText('Failed to load')).toHaveLength(2);
    expect(screen.getByText('frame content')).toBeTruthy();
  });

  it('prefers the opened-in-canvas message over the error', () => {
    renderFrame({
      isOpenedInCanvas: true,
      isError: true,
      labels: { errorLabel: 'Broken' },
    });

    expect(screen.queryByText('Broken')).toBeNull();
    expect(screen.getAllByText('Opened in canvas')).toHaveLength(2);
  });

  it('keeps the live region mounted before its text and fills it on a state change', () => {
    const { rerender } = renderFrame({ labels: { errorLabel: 'Broken' } });
    const region = screen.getByRole('status');

    expect(region.textContent).toBe('');

    rerender(
      <InlinePreviewFrame isError labels={{ errorLabel: 'Broken' }}>
        <p>frame content</p>
      </InlinePreviewFrame>,
    );

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Broken');
  });

  it('announces the opened-in-canvas state through the same region', () => {
    const { rerender } = renderFrame();
    const region = screen.getByRole('status');

    rerender(
      <InlinePreviewFrame isOpenedInCanvas>
        <p>frame content</p>
      </InlinePreviewFrame>,
    );

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Opened in canvas');
  });

  it('applies the title class and the color variables, and forwards class and style', () => {
    const { container } = renderFrame({
      title: 'Styled',
      titleClassName: 'my-title',
      className: 'my-root',
      style: { '--consumer-var': '1' } as React.CSSProperties,
      colors: { background: 'rgb(1, 2, 3)' },
    });

    expect(screen.getByText('Styled').className).toContain('my-title');
    // eslint-disable-next-line testing-library/no-node-access -- the unlabeled root card carries no role or text to query
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('my-root');
    expect(root.style.getPropertyValue('--ipf-bg')).toBe('rgb(1, 2, 3)');
    expect(root.style.getPropertyValue('--consumer-var')).toBe('1');
  });

  it('drops the border and rounding when borderless', () => {
    const { container } = renderFrame({ isBorderless: true });

    // eslint-disable-next-line testing-library/no-node-access -- the unlabeled root card carries no role or text to query
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).not.toContain('rounded-xl');
  });

  it('announces the loading label through the same region while loading, and nothing is drawn for it', () => {
    const { rerender } = renderFrame();
    const region = screen.getByRole('status');

    rerender(
      <InlinePreviewFrame isLoading labels={{ loadingLabel: 'Loading widget' }}>
        <p>frame content</p>
      </InlinePreviewFrame>,
    );

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Loading widget');
    expect(screen.getAllByText('Loading widget')).toHaveLength(1);
  });

  it('defaults the loading announcement to "Loading"', () => {
    renderFrame({ isLoading: true });

    expect(screen.getByRole('status').textContent).toBe('Loading');
  });

  it('prefers the error and opened-in-canvas messages over loading', () => {
    const { rerender } = renderFrame({ isLoading: true, isError: true });
    expect(screen.getByRole('status').textContent).toBe('Failed to load');

    rerender(
      <InlinePreviewFrame isLoading isOpenedInCanvas>
        <p>frame content</p>
      </InlinePreviewFrame>,
    );

    expect(screen.getByRole('status').textContent).toBe('Opened in canvas');
  });
});
