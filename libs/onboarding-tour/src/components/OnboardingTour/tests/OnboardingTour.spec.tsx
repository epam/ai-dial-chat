import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  OnboardingTourProps,
  OnboardingTourStep,
} from '../../../models/onboarding-tour';
import { OnboardingTourEndReason } from '../../../types/onboarding-tour-end-reason';
import { OnboardingTour } from '../OnboardingTour';

const byLabel = (label: string) => () => screen.queryByLabelText(label);

const stepsFixture = (): OnboardingTourStep[] => [
  {
    id: 'new-chat',
    title: 'Start a chat',
    description: 'Start a chat body',
    getTarget: byLabel('New chat'),
  },
  { id: 'composer', title: 'Ask here', getTarget: byLabel('Message') },
];

/* A host that clears the steps once the tour reports them finished. */
const Host = ({
  initialSteps,
  onFinish,
  ...tourProps
}: Partial<OnboardingTourProps> & {
  initialSteps: OnboardingTourStep[];
  onFinish: (ids: string[], reason: OnboardingTourEndReason) => void;
}) => {
  const [steps, setSteps] = useState(initialSteps);
  return (
    <>
      <button type="button" aria-label="New chat">
        +
      </button>
      <textarea aria-label="Message" />
      <OnboardingTour
        {...tourProps}
        steps={steps}
        onFinish={(ids, reason) => {
          onFinish(ids, reason);
          setSteps([]);
        }}
      />
    </>
  );
};

describe('OnboardingTour', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 10,
      left: 10,
      width: 40,
      height: 20,
    } as DOMRect);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /* The dimming is visual only, so it is asserted through its CSS classes. */
  const tourRoot = () =>
    // eslint-disable-next-line testing-library/no-node-access
    document.querySelector<HTMLElement>('.dial-onboarding-tour-root');
  const findCutout = () =>
    // eslint-disable-next-line testing-library/no-node-access
    tourRoot()?.querySelector<HTMLElement>('[class*="cutout"]');

  it('dims the page around a cut-out padded around the target', async () => {
    render(<Host initialSteps={stepsFixture()} onFinish={vi.fn()} />);
    /* jsdom gives Floating UI no layout, so only the padding around the
       40×20 target is asserted, not its position. */
    await waitFor(() => expect(findCutout()?.style.width).toBe('52px'));
    const cutout = findCutout();
    expect(cutout?.style.height).toBe('32px');
    expect(cutout?.getAttribute('aria-hidden')).toBe('true');
    // eslint-disable-next-line testing-library/no-node-access
    expect(tourRoot()?.querySelector('[class*="backdrop"]')).toBeNull();
  });

  it('applies the backdrop color override', () => {
    render(
      <Host
        initialSteps={stepsFixture()}
        onFinish={vi.fn()}
        colors={{ backdrop: 'rgb(1, 2, 3)' }}
      />,
    );
    expect(tourRoot()?.style.getPropertyValue('--ot-backdrop')).toBe(
      'rgb(1, 2, 3)',
    );
  });

  /* jsdom has no layout or hit-testing, so a click on a page button behind
     the layer cannot be shown to miss it; the classes that make the layer
     cover the viewport and take presses are the assertion. */
  it.each([
    ['next to its target', false],
    ['as a sheet', true],
  ])(
    'covers the page with a layer that takes presses while the card is %s',
    (_, isMobile) => {
      render(
        <Host
          initialSteps={stepsFixture()}
          onFinish={vi.fn()}
          isMobile={isMobile}
        />,
      );
      const classes = tourRoot()?.className.split(/\s+/) ?? [];
      expect(classes).toEqual(expect.arrayContaining(['fixed', 'inset-0']));
      expect(classes).not.toContain('pointer-events-none');
    },
  );

  it('docks the mobile sheet away from a target low on the screen', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: window.innerHeight - 40,
      left: 10,
      width: 40,
      height: 20,
    } as DOMRect);
    render(<Host initialSteps={stepsFixture()} onFinish={vi.fn()} isMobile />);
    await waitFor(() =>
      expect(screen.getByRole('dialog').className).toContain('top-4'),
    );
    expect(screen.getByRole('dialog').className).not.toContain('bottom-4');
  });

  it('docks the mobile sheet at the bottom for a target high on the screen', () => {
    render(<Host initialSteps={stepsFixture()} onFinish={vi.fn()} isMobile />);
    expect(screen.getByRole('dialog').className).toContain('bottom-4');
  });

  it('renders nothing without steps', () => {
    render(<OnboardingTour steps={[]} onFinish={vi.fn()} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('walks through the steps and reports them once done', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Host initialSteps={stepsFixture()} onFinish={onFinish} />);

    const dialog = screen.getByRole('dialog', { name: 'Start a chat' });
    expect(dialog.textContent).toContain('Step 1 of 2');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    // eslint-disable-next-line testing-library/no-node-access -- focus placement has no query; the focused element is the assertion
    await waitFor(() => expect(document.activeElement).toBe(dialog));

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog', { name: 'Ask here' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('dialog', { name: 'Start a chat' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onFinish).toHaveBeenCalledWith(
      ['new-chat', 'composer'],
      OnboardingTourEndReason.Done,
    );
  });

  it('counts the steps passed in an earlier visit', async () => {
    const user = userEvent.setup();
    render(
      <Host
        initialSteps={stepsFixture()}
        onFinish={vi.fn()}
        completedStepCount={2}
      />,
    );
    expect(
      screen.getByRole('dialog', { name: 'Start a chat' }).textContent,
    ).toContain('Step 3 of 4');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const last = screen.getByRole('dialog', { name: 'Ask here' });
    expect(last.textContent).toContain('Step 4 of 4');
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });

  it('reports each step the user moves past with Next', async () => {
    const user = userEvent.setup();
    const onStepComplete = vi.fn();
    render(
      <Host
        initialSteps={stepsFixture()}
        onFinish={vi.fn()}
        onStepComplete={onStepComplete}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onStepComplete).toHaveBeenCalledExactlyOnceWith('new-chat');

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onStepComplete).toHaveBeenCalledOnce();
  });

  it('keeps the tour open when the dimmed area is pressed', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Host initialSteps={stepsFixture()} onFinish={onFinish} />);

    const layer = tourRoot();
    expect(layer).toBeTruthy();
    await user.pointer({ keys: '[MouseLeft]', target: layer as HTMLElement });

    expect(onFinish).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Start a chat' })).toBeTruthy();
  });

  it('removes the layer and lets the page take clicks once the tour ends', async () => {
    const user = userEvent.setup();
    const onPageClick = vi.fn();
    render(
      <>
        <button type="button" onClick={onPageClick}>
          Page action
        </button>
        <Host initialSteps={stepsFixture().slice(0, 1)} onFinish={vi.fn()} />
      </>,
    );

    await user.click(screen.getByRole('button', { name: 'Done' }));

    expect(tourRoot()).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Page action' }));
    expect(onPageClick).toHaveBeenCalledOnce();
  });

  describe('outside-press listeners', () => {
    const onOutsidePress = vi.fn();

    beforeEach(() => {
      onOutsidePress.mockClear();
      document.addEventListener('pointerdown', onOutsidePress, true);
      document.addEventListener('mousedown', onOutsidePress);
    });

    afterEach(() => {
      document.removeEventListener('pointerdown', onOutsidePress, true);
      document.removeEventListener('mousedown', onOutsidePress);
    });

    it('keeps a press on the card from reaching them', async () => {
      const user = userEvent.setup();
      const onFinish = vi.fn();
      render(
        <Host initialSteps={stepsFixture().slice(0, 1)} onFinish={onFinish} />,
      );

      await user.click(screen.getByRole('button', { name: 'Done' }));

      expect(onOutsidePress).not.toHaveBeenCalled();
      expect(onFinish).toHaveBeenCalledOnce();
      await user.click(screen.getByRole('button', { name: 'New chat' }));
      expect(onOutsidePress).toHaveBeenCalled();
    });

    it('keeps a press on the dimmed area from reaching them', async () => {
      const user = userEvent.setup();
      render(
        <Host initialSteps={stepsFixture().slice(0, 1)} onFinish={vi.fn()} />,
      );

      await user.pointer({
        keys: '[MouseLeft]',
        target: tourRoot() as HTMLElement,
      });
      expect(onOutsidePress).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Done' }));
      await user.click(screen.getByRole('button', { name: 'New chat' }));
      expect(onOutsidePress).toHaveBeenCalled();
    });
  });

  describe('keyboard', () => {
    /* The card's controls in tab order on the first step: no Back yet. */
    const cardControls = () => [
      screen.getByRole('button', { name: 'Close tour' }),
      screen.getByRole('button', { name: 'Skip tour' }),
      screen.getByRole('button', { name: 'Next' }),
    ];
    const focused = () =>
      // eslint-disable-next-line testing-library/no-node-access -- focus placement has no query; the focused element is the assertion
      document.activeElement;

    it('marks the card as a modal dialog', () => {
      render(<Host initialSteps={stepsFixture()} onFinish={vi.fn()} />);
      expect(
        screen
          .getByRole('dialog', { name: 'Start a chat' })
          .getAttribute('aria-modal'),
      ).toBe('true');
    });

    it('traps Tab inside the open card', async () => {
      const user = userEvent.setup();
      render(<Host initialSteps={stepsFixture()} onFinish={vi.fn()} />);
      const dialog = screen.getByRole('dialog', { name: 'Start a chat' });
      await waitFor(() => expect(focused()).toBe(dialog));
      const [close, skip, next] = cardControls();

      /* Past the last control a focus guard takes focus and hands it on. */
      for (const expected of [close, skip, next, close, skip]) {
        await user.tab();
        await waitFor(() => expect(focused()).toBe(expected));
      }
    });

    it('traps Shift+Tab inside the open card', async () => {
      const user = userEvent.setup();
      render(<Host initialSteps={stepsFixture()} onFinish={vi.fn()} />);
      const [close, , next] = cardControls();
      close.focus();

      await user.tab({ shift: true });
      await waitFor(() => expect(focused()).toBe(next));
    });

    it('reports only the steps shown when closed with Escape and gives focus back', async () => {
      const user = userEvent.setup();
      const onFinish = vi.fn();
      const Tour = () => {
        const [steps, setSteps] = useState<OnboardingTourStep[]>([]);
        return (
          <>
            <button type="button" onClick={() => setSteps(stepsFixture())}>
              Start
            </button>
            <button type="button" aria-label="New chat" />
            <textarea aria-label="Message" />
            <OnboardingTour
              steps={steps}
              onFinish={(ids, reason) => {
                onFinish(ids, reason);
                setSteps([]);
              }}
            />
          </>
        );
      };
      render(<Tour />);

      await user.click(screen.getByRole('button', { name: 'Start' }));
      await user.keyboard('{Escape}');

      expect(screen.queryByRole('dialog')).toBeNull();
      expect(onFinish).toHaveBeenCalledWith(
        ['new-chat'],
        OnboardingTourEndReason.Closed,
      );
      await waitFor(() =>
        expect(focused()).toBe(screen.getByRole('button', { name: 'Start' })),
      );
    });
  });

  it('reports the close button as closed, not skipped', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Host initialSteps={stepsFixture()} onFinish={onFinish} />);

    await user.click(screen.getByRole('button', { name: 'Close tour' }));
    expect(onFinish).toHaveBeenCalledWith(
      ['new-chat'],
      OnboardingTourEndReason.Closed,
    );
  });

  it('offers Skip tour on the last step too', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Host initialSteps={stepsFixture()} onFinish={onFinish} />);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(onFinish).toHaveBeenCalledWith(
      ['new-chat', 'composer'],
      OnboardingTourEndReason.Skipped,
    );
  });

  it('reports Skip tour as skipped', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    render(<Host initialSteps={stepsFixture()} onFinish={onFinish} />);

    await user.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(onFinish).toHaveBeenCalledWith(
      ['new-chat'],
      OnboardingTourEndReason.Skipped,
    );
  });

  it('does not report a step skipped because its target was gone', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    const [newChat, composer] = stepsFixture();
    render(
      <Host
        initialSteps={[
          newChat,
          { id: 'missing', title: 'Gone', getTarget: () => null },
          composer,
        ]}
        onFinish={onFinish}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('dialog', { name: 'Ask here' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(onFinish).toHaveBeenCalledWith(
      ['new-chat', 'composer'],
      OnboardingTourEndReason.Done,
    );
  });

  it('returns focus to the element focused before each tour', async () => {
    const user = userEvent.setup();
    const Tours = () => {
      const [steps, setSteps] = useState<OnboardingTourStep[]>([]);
      return (
        <>
          <button type="button" onClick={() => setSteps(stepsFixture())}>
            First
          </button>
          <button type="button" onClick={() => setSteps(stepsFixture())}>
            Second
          </button>
          <button type="button" aria-label="New chat" />
          <textarea aria-label="Message" />
          <OnboardingTour steps={steps} onFinish={() => setSteps([])} />
        </>
      );
    };
    render(<Tours />);

    await user.click(screen.getByRole('button', { name: 'First' }));
    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(
        // eslint-disable-next-line testing-library/no-node-access -- focus placement has no query; the focused element is the assertion
        document.activeElement,
      ).toBe(screen.getByRole('button', { name: 'First' })),
    );

    await user.click(screen.getByRole('button', { name: 'Second' }));
    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(
        // eslint-disable-next-line testing-library/no-node-access -- focus placement has no query; the focused element is the assertion
        document.activeElement,
      ).toBe(screen.getByRole('button', { name: 'Second' })),
    );
  });

  it('skips a step whose target is gone', () => {
    const [, composer] = stepsFixture();
    render(
      <Host
        initialSteps={[
          { id: 'missing', title: 'Gone', getTarget: () => null },
          composer,
        ]}
        onFinish={vi.fn()}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Ask here' })).toBeTruthy();
  });

  it('finishes when no step has a target', () => {
    const onFinish = vi.fn();
    render(
      <Host
        initialSteps={[{ id: 'missing', title: 'Gone', getTarget: () => null }]}
        onFinish={onFinish}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onFinish).toHaveBeenCalledWith([], OnboardingTourEndReason.Done);
  });

  it('renders host labels', async () => {
    const user = userEvent.setup();
    render(
      <Host
        initialSteps={stepsFixture()}
        onFinish={vi.fn()}
        labels={{
          stepCounter: (current, total) => `${current}/${total}`,
          next: 'Weiter',
          skip: 'Überspringen',
          close: 'Schließen',
        }}
      />,
    );
    expect(screen.getByRole('dialog').textContent).toContain('1/2');
    expect(screen.getByRole('button', { name: 'Überspringen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Schließen' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Weiter' }));
    expect(screen.getByRole('dialog').textContent).toContain('2/2');
  });

  it('applies color overrides as custom properties', () => {
    render(
      <Host
        initialSteps={stepsFixture()}
        onFinish={vi.fn()}
        colors={{ cardBackground: 'red' }}
      />,
    );
    // eslint-disable-next-line testing-library/no-node-access -- the overlay root has no role; the custom property on it is the assertion
    const root = screen.getByRole('dialog').parentElement;
    expect(root?.style.getPropertyValue('--ot-card-bg')).toBe('red');
  });
});
