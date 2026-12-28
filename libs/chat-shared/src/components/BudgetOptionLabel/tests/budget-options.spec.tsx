import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  BUDGET_DEFAULT_OPTION_VALUE,
  BudgetValueLabel,
  buildBudgetSelectOptions,
  getBudgetLabelProps,
  getBudgetSelectValue,
  toBudgetId,
  type BudgetChoice,
  type BudgetDefaultOption,
} from '../budget-options';
import { BudgetOptionIcon } from '../BudgetOptionLabel';

const TINT = { background: '#d6edf9', foreground: '#1d4ed8' };
const teamA: BudgetChoice = {
  id: 'PRJ/team-a',
  title: 'Team A',
  costObject: 'PRJ',
  iconTint: TINT,
};
const personal: BudgetChoice = {
  id: 'ORG/personal',
  title: 'Personal',
  costObject: 'ORG',
  iconTint: TINT,
};
const defaultOption = (budget?: BudgetChoice): BudgetDefaultOption => ({
  prefix: 'Default (',
  suffix: ')',
  noneLabel: 'Default',
  budget,
});

describe('buildBudgetSelectOptions', () => {
  it('lists the Default option first, then a tinted option per held budget', () => {
    const options = buildBudgetSelectOptions({
      options: [personal, teamA],
      defaultOption: defaultOption(teamA),
    });

    expect(options.map((option) => option.value)).toEqual([
      BUDGET_DEFAULT_OPTION_VALUE,
      'ORG/personal',
      'PRJ/team-a',
    ]);
    expect(options.map((option) => option.label)).toEqual([
      'Default (Team A PRJ)',
      'Personal ORG',
      'Team A PRJ',
    ]);
  });

  it('reads the none label when no Default budget resolves', () => {
    const [first] = buildBudgetSelectOptions({
      options: [teamA],
      defaultOption: defaultOption(),
    });

    expect(first.label).toBe('Default');
  });

  it('offers no Default option without one', () => {
    const options = buildBudgetSelectOptions({ options: [teamA] });

    expect(options.map((option) => option.value)).toEqual(['PRJ/team-a']);
  });

  it('renders the labels with the neutral and tinted icons', () => {
    const options = buildBudgetSelectOptions({
      options: [teamA],
      defaultOption: defaultOption(teamA),
    });

    render(<>{options.map((option) => option.labelNode)}</>);

    expect(screen.getByText('Default (')).toBeTruthy();
    expect(screen.getAllByText('Team A')).toHaveLength(2);
  });
});

describe('getBudgetLabelProps', () => {
  it('uses the tinted icon for a held budget', () => {
    expect(
      getBudgetLabelProps({ value: 'PRJ/team-a', options: [teamA] }),
    ).toMatchObject({
      title: 'Team A',
      costObject: 'PRJ',
      icon: BudgetOptionIcon.Tinted,
      iconTint: TINT,
    });
  });

  it('shows the raw id with no icon and no cost object for a budget not held', () => {
    const props = getBudgetLabelProps({
      value: 'PRJ/old',
      options: [teamA],
      defaultOption: defaultOption(teamA),
    });

    expect(props).toMatchObject({
      title: 'PRJ/old',
      icon: BudgetOptionIcon.None,
    });
    expect(props?.costObject).toBeUndefined();
  });

  it('shows the Default wording with the neutral icon for null', () => {
    expect(
      getBudgetLabelProps({
        value: null,
        options: [teamA],
        defaultOption: defaultOption(teamA),
      }),
    ).toMatchObject({
      title: 'Team A',
      costObject: 'PRJ',
      icon: BudgetOptionIcon.Neutral,
      prefix: 'Default (',
      suffix: ')',
    });
    expect(
      getBudgetLabelProps({
        value: null,
        options: [teamA],
        defaultOption: defaultOption(),
      }),
    ).toMatchObject({ title: 'Default', icon: BudgetOptionIcon.Neutral });
  });

  it('returns null for null without a Default option', () => {
    expect(getBudgetLabelProps({ value: null, options: [teamA] })).toBeNull();
  });
});

describe('BudgetValueLabel', () => {
  it('renders the Default wording around the Default budget', () => {
    const { container } = render(
      <BudgetValueLabel
        value={null}
        options={[teamA]}
        defaultOption={defaultOption(teamA)}
      />,
    );

    expect(container.textContent).toBe('Default (Team A PRJ)');
  });

  it('renders nothing for null without a Default option', () => {
    const { container } = render(
      <BudgetValueLabel value={null} options={[teamA]} />,
    );

    expect(container.textContent).toBe('');
  });
});

describe('getBudgetSelectValue', () => {
  it('selects the Default sentinel for null when the selector has a Default option', () => {
    expect(getBudgetSelectValue(null, [teamA], true)).toEqual({
      value: BUDGET_DEFAULT_OPTION_VALUE,
      customSelectedValue: undefined,
    });
  });

  it('selects nothing for null without a Default option', () => {
    expect(getBudgetSelectValue(null, [teamA], false).value).toBeUndefined();
  });

  it('selects a held budget as is', () => {
    expect(getBudgetSelectValue('PRJ/team-a', [teamA], true)).toEqual({
      value: 'PRJ/team-a',
      customSelectedValue: undefined,
    });
  });

  it('shows a budget not held as its raw id', () => {
    expect(getBudgetSelectValue('PRJ/old', [teamA], true)).toEqual({
      value: 'PRJ/old',
      customSelectedValue: 'PRJ/old',
    });
  });
});

describe('toBudgetId', () => {
  it('maps the Default sentinel to null and any other value to itself', () => {
    expect(toBudgetId(BUDGET_DEFAULT_OPTION_VALUE)).toBeNull();
    expect(toBudgetId('PRJ/team-a')).toBe('PRJ/team-a');
  });
});
