import type { StarterOption } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { STARTER_BUTTONS_CLASS } from '../../../constants/public-class-names';
import { StarterButtons } from '../StarterButtons';

const labels = { list: 'Conversation starters', overflow: 'More starters' };

const buildStarters = (count: number): StarterOption[] =>
  Array.from({ length: count }, (_, index) => ({
    const: index,
    title: `Starter ${index}`,
    'dial:widgetOptions': {
      populateText: `Prompt ${index}`,
      submit: false,
      confirmationMessage: null,
    },
  }));

/*
 * Walking up to an unlabeled container is the only way to assert a class on it:
 * the element has no role or text of its own, and querying *by* the class would
 * still pass with the class on the wrong node.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`.${className}`);

describe('StarterButtons', () => {
  it('collapses the starters that do not fit into an overflow menu by default', () => {
    render(
      <StarterButtons
        starters={buildStarters(6)}
        onSelect={vi.fn()}
        labels={labels}
      />,
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByRole('button', { name: labels.overflow })).toBeDefined();
    expect(screen.queryByText('Starter 5')).toBeNull();
  });

  it('renders every starter and no overflow menu when collapsing is off', () => {
    render(
      <StarterButtons
        starters={buildStarters(6)}
        onSelect={vi.fn()}
        isCollapsible={false}
        labels={labels}
      />,
    );

    expect(screen.getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByText('Starter 5')).toBeDefined();
    expect(screen.queryByRole('button', { name: labels.overflow })).toBeNull();
  });

  it('renders the default sparkles icon on each starter button', () => {
    render(
      <StarterButtons
        starters={buildStarters(1)}
        onSelect={vi.fn()}
        labels={labels}
      />,
    );

    const button = screen.getByRole('button', { name: 'Starter 0' });
    // eslint-disable-next-line testing-library/no-node-access -- the sparkles icon is aria-hidden and has no accessible role or text to query
    expect(button.querySelector('svg')).toBeTruthy();
  });

  it('omits the starter icon when isIconHidden is true', () => {
    render(
      <StarterButtons
        starters={buildStarters(1)}
        onSelect={vi.fn()}
        isIconHidden
        labels={labels}
      />,
    );

    const button = screen.getByRole('button', { name: 'Starter 0' });
    // eslint-disable-next-line testing-library/no-node-access -- the sparkles icon is aria-hidden and has no accessible role or text to query
    expect(button.querySelector('svg')).toBeNull();
  });

  /*
   * The public class names are this package's styling contract. A lost class
   * fails silently: the build passes and a host's stylesheet simply stops
   * applying. Each case locates the list by its role first, so a class that
   * landed on the wrong node cannot pass.
   */
  describe('public class names', () => {
    it.each([
      { layout: 'collapsible', isCollapsible: true },
      { layout: 'non-collapsible', isCollapsible: false },
    ])(
      'stamps the list and the wrapper around it in the $layout layout',
      ({ isCollapsible }) => {
        render(
          <StarterButtons
            starters={buildStarters(1)}
            onSelect={vi.fn()}
            isCollapsible={isCollapsible}
            labels={labels}
          />,
        );

        const list = screen.getByRole('list', { name: labels.list });
        expect(list.classList).toContain(STARTER_BUTTONS_CLASS.list);
        expect(closestWithClass(list, STARTER_BUTTONS_CLASS.root)).toBeTruthy();
      },
    );
  });
});
