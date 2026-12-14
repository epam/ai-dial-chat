import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SKILLS_CLASS } from '../../../constants/public-class-names';
import { ChatSkillDetailsTrigger } from '../../../types/chat-skill-details-trigger';
import { SkillUnresolvedReason } from '../../../types/skill-unresolved-reason';
import { ChatSkill } from '../ChatSkill';
import styles from '../ChatSkill.module.scss';

const DESKTOP_WIDTH = 1024;

const setViewportWidth = (width: number) => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
};

describe('ChatSkill', () => {
  afterEach(() => setViewportWidth(DESKTOP_WIDTH));

  it('opens the not-shared message on tap and closes it on a press outside on a mobile screen', async () => {
    setViewportWidth(375);
    const user = userEvent.setup();

    render(
      <>
        <ChatSkill
          name="summarize"
          path="skills/bucket/summarize"
          unresolvedReason={SkillUnresolvedReason.NotShared}
          detailsTrigger={ChatSkillDetailsTrigger.Click}
          onViewDetails={vi.fn()}
        />
        <button>Outside</button>
      </>,
    );

    await user.click(screen.getByLabelText('/summarize'));

    const message =
      "You don't have access to this skill, so its details aren't shown. Ask the chat owner to share it with you.";

    expect(await screen.findByText(message)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Outside' }));

    expect(screen.queryByText(message)).toBeNull();
  });

  it('opens its description card on hover in the default hover mode', async () => {
    const user = userEvent.setup();

    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        description="Summarizes the supplied text."
        onViewDetails={vi.fn()}
      />,
    );

    await user.hover(screen.getByLabelText('/summarize'));

    expect(
      await screen.findByText('Summarizes the supplied text.'),
    ).toBeTruthy();
  });

  it('opens its description card only after click in click mode', async () => {
    const user = userEvent.setup();
    const onViewDetails = vi.fn();

    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        description="Summarizes the supplied text."
        detailsTrigger={ChatSkillDetailsTrigger.Click}
        onViewDetails={onViewDetails}
      />,
    );

    expect(screen.queryByText('Summarizes the supplied text.')).toBeNull();

    await user.click(screen.getByLabelText('/summarize'));

    expect(
      await screen.findByText('Summarizes the supplied text.'),
    ).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'View details' }));

    expect(onViewDetails).toHaveBeenCalledWith('skills/bucket/summarize');
  });

  it.each(['{Enter}', ' '])(
    'opens its description card with %s in click mode',
    async (key) => {
      const user = userEvent.setup();

      render(
        <ChatSkill
          name="summarize"
          path="skills/bucket/summarize"
          description="Summarizes the supplied text."
          detailsTrigger={ChatSkillDetailsTrigger.Click}
          onViewDetails={vi.fn()}
        />,
      );

      const chip = screen.getByLabelText('/summarize');
      chip.focus();
      await user.keyboard(key);

      expect(
        await screen.findByText('Summarizes the supplied text.'),
      ).toBeTruthy();
    },
  );

  it('shows the deleted message with no View details button when unresolvedReason is deleted', async () => {
    const user = userEvent.setup();

    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        description="Summarizes the supplied text."
        unresolvedReason={SkillUnresolvedReason.Deleted}
        detailsTrigger={ChatSkillDetailsTrigger.Click}
        onViewDetails={vi.fn()}
      />,
    );

    await user.click(screen.getByLabelText('/summarize'));

    expect(
      await screen.findByText(
        'This skill has been deleted. Its details are no longer available.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Summarizes the supplied text.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'View details' })).toBeNull();
  });

  it('shows the not-shared message with no View details button when unresolvedReason is not-shared', async () => {
    const user = userEvent.setup();

    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        description="Summarizes the supplied text."
        unresolvedReason={SkillUnresolvedReason.NotShared}
        detailsTrigger={ChatSkillDetailsTrigger.Click}
        onViewDetails={vi.fn()}
      />,
    );

    await user.click(screen.getByLabelText('/summarize'));

    expect(
      await screen.findByText(
        "You don't have access to this skill, so its details aren't shown. Ask the chat owner to share it with you.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Summarizes the supplied text.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'View details' })).toBeNull();
  });

  it('opens the unresolved tooltip via keyboard focus in click mode with no keyboard-actionable View details', async () => {
    const user = userEvent.setup();

    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        unresolvedReason={SkillUnresolvedReason.NotShared}
        detailsTrigger={ChatSkillDetailsTrigger.Click}
        onViewDetails={vi.fn()}
      />,
    );

    const chip = screen.getByLabelText('/summarize');
    chip.focus();
    await user.keyboard('{Enter}');

    expect(
      await screen.findByText(
        "You don't have access to this skill, so its details aren't shown. Ask the chat owner to share it with you.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'View details' })).toBeNull();
  });

  it('renders the /{name} label the same way whether or not unresolvedReason is set', () => {
    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        unresolvedReason={SkillUnresolvedReason.Deleted}
        onViewDetails={vi.fn()}
      />,
    );

    const chip = screen.getByLabelText('/summarize');
    expect(chip.className).toContain('dial-body-paragraph-text');
    expect(chip.className).toContain(styles.chip);
    expect(chip.className).not.toContain(styles.unsupported);
  });

  it('lays the chip out inline so it wraps at the same points as the raw textarea text', () => {
    render(
      <ChatSkill
        name="qa-dev-rs-haiku-0923"
        path="skills/bucket/qa-dev-rs-haiku-0923"
        onViewDetails={vi.fn()}
      />,
    );

    const chipClasses = screen
      .getByLabelText('/qa-dev-rs-haiku-0923')
      .className.split(' ');
    expect(chipClasses).toContain('inline');
    expect(chipClasses).not.toContain('inline-block');
  });
});

describe('ChatSkill — slash width', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('re-measures the slash when its inherited font changes size', () => {
    let notifyResize: () => void = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notifyResize = callback;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 5 } as DOMRect);

    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        onViewDetails={vi.fn()}
      />,
    );
    const name = screen.getByText('summarize');
    expect(name.style.paddingInlineStart).toBe('5px');

    rectSpy.mockReturnValue({ width: 6 } as DOMRect);
    act(() => notifyResize());

    expect(name.style.paddingInlineStart).toBe('6px');
  });

  it('keeps the slash width after View details remounts the chip', async () => {
    // Only the chip's own slash observers — Floating UI observes too.
    const notifyResizes: Array<() => void> = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: () => void) {}
        observe = (target: Element) => {
          if (target.textContent === '/') notifyResizes.push(this.callback);
        };
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        return { width: this.isConnected ? 5 : 0 } as DOMRect;
      },
    );
    const user = userEvent.setup();

    render(
      <ChatSkill
        name="summarize"
        path="skills/bucket/summarize"
        description="Summarizes the supplied text."
        detailsTrigger={ChatSkillDetailsTrigger.Click}
        onViewDetails={vi.fn()}
      />,
    );

    await user.click(screen.getByLabelText('/summarize'));
    await user.click(
      await screen.findByRole('button', { name: 'View details' }),
    );
    // A detached node's observer reports its 0px size after removal.
    act(() => notifyResizes.forEach((notify) => notify()));

    expect(screen.getByText('summarize').style.paddingInlineStart).toBe('5px');
  });
});

/*
 * The public class names are this package's styling contract. A lost class
 * fails silently — the build passes, types pass, lint passes, and a host's
 * stylesheet simply stops applying. Each case locates the chip by its label
 * first: querying *by* the class would still pass with the class on the wrong
 * node.
 */
describe('ChatSkill — public class name', () => {
  it.each([
    { state: 'default', isUnsupported: false },
    { state: 'unsupported', isUnsupported: true },
  ])('stamps the composer chip in the $state state', ({ isUnsupported }) => {
    render(
      <ChatSkill
        name="summarize"
        path="skills/summarize"
        isUnsupported={isUnsupported}
        onViewDetails={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('/summarize').classList).toContain(
      SKILLS_CLASS.chip,
    );
  });
});
