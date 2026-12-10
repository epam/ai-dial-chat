import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PublicationRule,
  PublicationRuleFunction,
} from '../../../models/publish';
import { PublishAccessRules } from '../PublishAccessRules';

const isDisabled = (element: Element): boolean =>
  (element as HTMLButtonElement).disabled === true;

const mockRule: PublicationRule = {
  source: 'role',
  function: PublicationRuleFunction.Contain,
  targets: ['engineering'],
};

vi.mock('../../PublishAccessRuleEditor/PublishAccessRuleEditor', () => ({
  PublishAccessRuleEditor: ({
    onSave,
    onCancel,
    isSaveDisabled,
  }: {
    onSave: (rule: PublicationRule) => void;
    onCancel: () => void;
    isSaveDisabled?: boolean;
  }) => (
    <div>
      <button onClick={() => onSave(mockRule)} disabled={isSaveDisabled}>
        Save mock rule
      </button>
      {/* Reaches `onSave` whatever `isSaveDisabled` says, to prove the section ignores it too. */}
      <button onClick={() => onSave(mockRule)}>Force save</button>
      <button onClick={onCancel}>Cancel editor</button>
    </div>
  ),
}));

const existingRule: PublicationRule = {
  source: 'title',
  function: PublicationRuleFunction.Equal,
  targets: ['Internal Tools'],
};

const buildRules = (count: number): PublicationRule[] =>
  Array.from({ length: count }, (_, i) => ({
    source: 'role',
    function: PublicationRuleFunction.Contain,
    targets: [`team-${i}`],
  }));

const renderRules = (
  props?: Partial<Parameters<typeof PublishAccessRules>[0]>,
) => {
  const onRulesChange = vi.fn();
  const utils = render(
    <PublishAccessRules
      rules={[]}
      onRulesChange={onRulesChange}
      sourceOptions={['title', 'role']}
      {...props}
    />,
  );
  return { onRulesChange, ...utils };
};

/* Physical-direction utilities that would not flip under `dir="rtl"`. */
const PHYSICAL_CLASS =
  /(^|\s)(rtl:)?(m[lr]|p[lr]|left|right|text-left|text-right|border-[lr]|rounded-[lr])(-|$|\s)/;

describe('PublishAccessRules', () => {
  it('renders under dir="rtl" with logical classes only and unmirrored symmetric icons', () => {
    render(
      <div dir="rtl">
        <PublishAccessRules
          rules={[existingRule]}
          onRulesChange={vi.fn()}
          sourceOptions={['title']}
        />
      </div>,
    );

    expect(screen.getByRole('button', { name: 'Add rule' })).toBeTruthy();
    // eslint-disable-next-line testing-library/no-node-access -- class names have no accessible role or text to query
    const classNames = Array.from(document.querySelectorAll('[class]')).map(
      (element) => element.getAttribute('class') ?? '',
    );
    expect(classNames.filter((name) => PHYSICAL_CLASS.test(name))).toEqual([]);
    // eslint-disable-next-line testing-library/no-node-access -- see above
    expect(document.querySelector('[class*="scale-x-[-1]"]')).toBeNull();
  });

  it('renders no "Clear all" control with zero rules', () => {
    renderRules();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('renders existing rules as chips with source, function label, and joined targets', () => {
    renderRules({
      rules: [
        {
          source: 'role',
          function: PublicationRuleFunction.Contain,
          targets: ['engineering', 'support'],
        },
      ],
    });
    expect(screen.getByText(/engineering Or support/)).toBeTruthy();
  });

  it('adds a rule and announces it via the live region', async () => {
    const { onRulesChange } = renderRules();
    await userEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Save mock rule' }),
    );

    expect(onRulesChange).toHaveBeenCalledWith([mockRule]);
    expect(screen.getByRole('status').textContent).toBe('Rule added.');
  });

  it('removes one rule via its chip control, keeping the others', async () => {
    const rules: PublicationRule[] = [
      existingRule,
      mockRule,
      {
        source: 'dial_roles',
        function: PublicationRuleFunction.Regex,
        targets: ['^eng-.*$'],
      },
    ];
    const { onRulesChange } = renderRules({ rules });

    await userEvent.click(
      screen.getByRole('button', {
        name: 'Remove rule for role: engineering',
      }),
    );

    expect(onRulesChange).toHaveBeenCalledWith([rules[0], rules[2]]);
    expect(screen.getByRole('status').textContent).toBe('Rule removed.');
  });

  it('clears every rule via "Clear all"', async () => {
    const { onRulesChange } = renderRules({ rules: [existingRule, mockRule] });

    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));

    expect(onRulesChange).toHaveBeenCalledWith([]);
    expect(screen.getByRole('status').textContent).toBe('All rules cleared.');
  });

  it('disables every control when disabled is true', () => {
    renderRules({ rules: [existingRule], disabled: true });
    expect(isDisabled(screen.getByRole('button', { name: 'Add rule' }))).toBe(
      true,
    );
    expect(isDisabled(screen.getByRole('button', { name: 'Clear all' }))).toBe(
      true,
    );
    expect(
      isDisabled(screen.getByRole('button', { name: /Remove rule for title/ })),
    ).toBe(true);
  });

  it('blocks adding a 21st rule', () => {
    renderRules({ rules: buildRules(20) });

    expect(isDisabled(screen.getByRole('button', { name: 'Add rule' }))).toBe(
      true,
    );
  });

  it('explains why "Add rule" is disabled once the rule limit is reached', () => {
    renderRules({ rules: buildRules(20) });

    expect(
      screen.getByText(
        'Rule limit reached (20). Remove a rule to add another.',
      ),
    ).toBeTruthy();
  });

  it('shows no rule-limit hint while more rules can still be added', () => {
    renderRules({ rules: buildRules(19) });

    expect(screen.queryByText(/Rule limit reached/)).toBeNull();
  });

  it('styles "Clear all" with the primary ghost appearance so its active state is distinguishable', () => {
    renderRules({ rules: [existingRule] });

    expect(
      screen
        .getByRole('button', { name: 'Clear all' })
        .classList.contains('dial-kit-primary-ghost-button'),
    ).toBe(true);
  });

  it('draws the rules list as a skeleton while loading, without a spinner, and keeps Add rule rendered but disabled', () => {
    renderRules({ isLoading: true, folderName: 'Published models' });

    expect(
      // eslint-disable-next-line testing-library/no-node-access -- the busy container has no role of its own
      document.querySelector('[aria-busy="true"]'),
    ).toBeTruthy();
    expect(screen.queryByRole('img', { name: /loading/i })).toBeNull();
    expect(screen.queryByText('Loading existing rules…')).toBeNull();
    expect(
      screen.getByRole('group', { name: 'Allow access if all match' }),
    ).toBeTruthy();
    expect(isDisabled(screen.getByRole('button', { name: 'Add rule' }))).toBe(
      true,
    );
  });

  it('shows a non-blocking error notice without disabling Add rule', () => {
    renderRules({ hasLoadError: true });
    expect(
      screen.getByText(/Couldn't load existing rules for this folder/),
    ).toBeTruthy();
    expect(isDisabled(screen.getByRole('button', { name: 'Add rule' }))).toBe(
      false,
    );
  });

  it('announces that existing rules were loaded when isLoading transitions to false with a non-empty result', () => {
    const { rerender } = render(
      <PublishAccessRules
        rules={[]}
        onRulesChange={vi.fn()}
        sourceOptions={[]}
        isLoading
      />,
    );

    rerender(
      <PublishAccessRules
        rules={[existingRule]}
        onRulesChange={vi.fn()}
        sourceOptions={[]}
        isLoading={false}
      />,
    );

    expect(screen.getByRole('status').textContent).toBe(
      'Existing rules loaded for the selected folder.',
    );
  });

  describe('destination-folder scope', () => {
    it('names the folder the rules apply to when one is selected', () => {
      renderRules({ folderName: 'Published models' });

      expect(
        screen.getByText(/These rules apply to "Published models"/),
      ).toBeTruthy();
    });

    it('points the user at the folder picker when no folder is selected', () => {
      renderRules();

      expect(
        screen.getByText(
          'Access rules apply to the destination folder — pick a folder above to set its rules.',
        ),
      ).toBeTruthy();
    });

    it('warns that existing rules have no destination while no folder is selected', () => {
      renderRules({ rules: [existingRule] });

      expect(
        screen.getByText(
          'These rules have no destination yet. Select a folder above to apply them.',
        ),
      ).toBeTruthy();
    });

    it('drops the no-destination warning once a folder is selected', () => {
      renderRules({ rules: [existingRule], folderName: 'Shared' });

      expect(screen.queryByText(/have no destination yet/)).toBeNull();
    });

    it('exposes the section as a group named by its heading', () => {
      renderRules();

      expect(
        screen.getByRole('group', { name: 'Allow access if all match' }),
      ).toBeTruthy();
    });
  });

  it('cancelling the editor does not add a rule', async () => {
    const { onRulesChange } = renderRules();
    await userEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel editor' }),
    );

    expect(onRulesChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Save mock rule' })).toBeNull();
  });

  it('every chip remove control is keyboard-operable', async () => {
    const { onRulesChange } = renderRules({ rules: [existingRule] });
    const removeButton = screen.getByRole('button', {
      name: /Remove rule for title/,
    });
    removeButton.focus();
    await userEvent.keyboard('{Enter}');

    expect(onRulesChange).toHaveBeenCalledWith([]);
  });

  it('returns focus to the "Add rule" trigger after saving a rule', async () => {
    renderRules();
    const addRuleButton = screen.getByRole('button', { name: 'Add rule' });
    await userEvent.click(addRuleButton);
    await userEvent.click(
      screen.getByRole('button', { name: 'Save mock rule' }),
    );

    expect(addRuleButton.matches(':focus')).toBe(true);
  });

  it('returns focus to the "Add rule" trigger after cancelling the editor', async () => {
    renderRules();
    const addRuleButton = screen.getByRole('button', { name: 'Add rule' });
    await userEvent.click(addRuleButton);
    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel editor' }),
    );

    expect(addRuleButton.matches(':focus')).toBe(true);
  });
});

describe('PublishAccessRules — loading existing rules', () => {
  const LOADING_TEXT = 'Loading existing rules…';
  const getBusyRegion = () =>
    // eslint-disable-next-line testing-library/no-node-access -- the busy container has no role of its own
    document.querySelector('[aria-busy="true"]');
  const getAnnouncements = () =>
    screen.getAllByRole('status').map((region) => region.textContent);
  const renderLoading = (
    props: Partial<Parameters<typeof PublishAccessRules>[0]> = {},
  ) => (
    <PublishAccessRules
      rules={[]}
      onRulesChange={vi.fn()}
      sourceOptions={['title']}
      folderName="Published models"
      isLoading
      {...props}
    />
  );

  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces the load once the skeleton is drawn and nothing for rules that arrive within the show delay', () => {
    vi.useFakeTimers();
    const { rerender } = render(renderLoading());
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS - 1);
    });
    expect(getAnnouncements()).not.toContain(LOADING_TEXT);

    rerender(renderLoading({ isLoading: false, rules: [existingRule] }));

    expect(getBusyRegion()).toBeNull();
    expect(getAnnouncements()).not.toContain(LOADING_TEXT);
    expect(screen.getByText(/Internal Tools/)).toBeTruthy();
  });

  it('keeps a drawn skeleton for its minimum time, then crossfades the rules in and announces them', () => {
    vi.useFakeTimers();
    const { rerender } = render(renderLoading());
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    expect(getAnnouncements()).toContain(LOADING_TEXT);

    rerender(renderLoading({ isLoading: false, rules: [existingRule] }));
    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
    });

    expect(screen.queryByText(/Internal Tools/)).toBeNull();
    expect(getAnnouncements()).not.toContain(
      'Existing rules loaded for the selected folder.',
    );

    act(() => {
      vi.advanceTimersByTime(1);
    });

    /* The crossfade: the rules are in while the leaving skeleton still lies over them. */
    expect(screen.getByText(/Internal Tools/)).toBeTruthy();
    expect(getBusyRegion()).toBeTruthy();
    expect(getAnnouncements()).toContain(
      'Existing rules loaded for the selected folder.',
    );

    act(() => {
      vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS);
    });

    expect(getBusyRegion()).toBeNull();
  });

  it('keeps Add rule disabled until the loaded rules are shown, so a new rule is never added behind the skeleton', () => {
    vi.useFakeTimers();
    const { rerender } = render(renderLoading());
    const getAddRule = () => screen.getByRole('button', { name: 'Add rule' });
    expect(isDisabled(getAddRule())).toBe(true);

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    rerender(renderLoading({ isLoading: false, rules: [existingRule] }));
    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
    });

    expect(screen.queryByText(/Internal Tools/)).toBeNull();
    expect(isDisabled(getAddRule())).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(screen.getByText(/Internal Tools/)).toBeTruthy();
    expect(isDisabled(getAddRule())).toBe(false);
  });

  it("disables Save of an editor opened before another folder's rules start loading, and adds no rule meanwhile", async () => {
    const onRulesChange = vi.fn();
    const { rerender } = render(
      renderLoading({ isLoading: false, rules: [existingRule], onRulesChange }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add rule' }));
    const getSave = () =>
      screen.getByRole('button', { name: 'Save mock rule' });
    expect(isDisabled(getSave())).toBe(false);

    rerender(renderLoading({ isLoading: true, rules: [], onRulesChange }));

    expect(isDisabled(getSave())).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Force save' }));
    expect(onRulesChange).not.toHaveBeenCalled();
    expect(getAnnouncements()).not.toContain('Rule added.');
    expect(screen.getByRole('button', { name: 'Cancel editor' })).toBeTruthy();
  });

  it('enables Add rule at once for rules that arrive within the show delay', () => {
    vi.useFakeTimers();
    const { rerender } = render(renderLoading());
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS - 1);
    });

    rerender(renderLoading({ isLoading: false, rules: [existingRule] }));

    expect(isDisabled(screen.getByRole('button', { name: 'Add rule' }))).toBe(
      false,
    );
  });

  it('keeps the load error back until a drawn skeleton has met its minimum time', () => {
    vi.useFakeTimers();
    const { rerender } = render(renderLoading());
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    rerender(renderLoading({ isLoading: false, hasLoadError: true }));

    expect(
      screen.queryByText(/Couldn't load existing rules for this folder/),
    ).toBeNull();

    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS);
    });

    expect(
      screen.getByText(/Couldn't load existing rules for this folder/),
    ).toBeTruthy();
  });
});
