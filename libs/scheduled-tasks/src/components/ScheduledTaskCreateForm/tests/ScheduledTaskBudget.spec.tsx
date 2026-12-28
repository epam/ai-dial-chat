import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../tools/testing/skeleton.mjs';
import type {
  ScheduledTaskBudgetOption,
  ScheduledTaskCreateFormBudget,
} from '../../../models/scheduled-task-budget-props';
import type {
  ScheduledTaskCreateFormProps,
  ScheduledTaskCreateFormValues,
} from '../../../models/scheduled-task-create-form-props';
import { ScheduledTaskRepeat } from '../../../types/scheduled-task-schedule';
import { ScheduledTaskCreateForm } from '../ScheduledTaskCreateForm';

vi.mock('@epam/ai-dial-ui-kit/editors', () => ({
  LazyMarkdownEditor: () =>
    Promise.resolve({ MarkdownEditor: () => <textarea aria-label="Editor" /> }),
}));

const TINT = { background: '#d6edf9', foreground: '#1d4ed8' };
const teamA: ScheduledTaskBudgetOption = {
  id: 'PRJ/team-a',
  title: 'Team A',
  costObject: 'PRJ',
  iconTint: TINT,
};
const personal: ScheduledTaskBudgetOption = {
  id: 'ORG/personal',
  title: 'Personal',
  costObject: 'ORG',
  iconTint: TINT,
};

const baseValues: ScheduledTaskCreateFormValues = {
  displayName: 'Report',
  repeat: ScheduledTaskRepeat.Daily,
  time: '09:00',
  timezone: 'UTC',
  modelId: 'gpt',
  prompt: 'Do it',
  budget: null,
};

const budgetGroup = (
  overrides?: Partial<ScheduledTaskCreateFormBudget>,
): ScheduledTaskCreateFormBudget => ({
  options: [personal, teamA],
  defaultBudget: teamA,
  ...overrides,
});

const buildProps = (
  overrides?: Partial<ScheduledTaskCreateFormProps>,
): ScheduledTaskCreateFormProps => ({
  labels: {
    pageTitle: 'New task',
    backButtonLabel: 'Back',
    detailsSectionTitle: 'Details',
    detailsSectionSubtitle: 'Basic info',
    configurationSectionTitle: 'Configuration',
    displayNameLabel: 'Name',
    displayNameRequired: 'Name is required',
    runAtLabel: 'Date and time',
    runAtPlaceholder: 'Pick date and time',
    timeLabel: 'Time',
    timeInvalidLabel: 'Enter a valid time',
    repeatLabel: 'Repeat',
    repeatOptions: [{ key: ScheduledTaskRepeat.Daily, label: 'Daily' }],
    dayOfWeekLabel: 'Day',
    dayOfMonthLabel: 'Day of month',
    minuteLabel: 'Minute',
    daysOfWeekLabel: 'Days',
    customDayOptions: [{ value: '0', shortLabel: 'M', fullName: 'Monday' }],
    startDateLabel: 'Start date',
    startDatePlaceholder: 'Pick start date',
    endDateLabel: 'End date',
    endDatePlaceholder: 'Pick end date',
    modelOrAgentLabel: 'Model or Agent',
    descriptionLabel: 'Description',
    instructionsLabel: 'Instructions',
    cancelButtonLabel: 'Cancel',
    createButtonLabel: 'Save',
  },
  values: baseValues,
  errors: {},
  modelSelector: <button type="button">Select Model or Agent</button>,
  modelLabelId: 'model-label',
  onFieldChange: vi.fn(),
  onBack: vi.fn(),
  onCancel: vi.fn(),
  onSubmit: vi.fn(),
  ...overrides,
});

describe('ScheduledTaskCreateForm: Budget field', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders no Budget field without the budget group', () => {
    render(<ScheduledTaskCreateForm {...buildProps()} />);

    expect(screen.queryByText('Budget')).toBeNull();
    expect(screen.queryByRole('combobox', { name: /Budget/ })).toBeNull();
  });

  it('shows Default with the default budget name and its cost object', () => {
    render(
      <ScheduledTaskCreateForm {...buildProps({ budget: budgetGroup() })} />,
    );

    expect(
      screen.getByRole('combobox', { name: 'Budget, Default (Team A PRJ)' }),
    ).toBeTruthy();
    expect(screen.getByText('Team A')).toBeTruthy();
    expect(screen.getByText('PRJ')).toBeTruthy();
  });

  it('reads Default when no default budget resolves', () => {
    render(
      <ScheduledTaskCreateForm
        {...buildProps({ budget: budgetGroup({ defaultBudget: undefined }) })}
      />,
    );

    expect(
      screen.getByRole('combobox', { name: 'Budget, Default' }),
    ).toBeTruthy();
  });

  it('lists Default first, then the budgets in the given order', async () => {
    render(
      <ScheduledTaskCreateForm {...buildProps({ budget: budgetGroup() })} />,
    );

    await userEvent.click(screen.getByRole('combobox', { name: /Budget/ }));

    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Default (Team A PRJ)', 'Personal ORG', 'Team A PRJ']);
  });

  it('reports the picked budget id', async () => {
    const props = buildProps({ budget: budgetGroup() });
    render(<ScheduledTaskCreateForm {...props} />);

    await userEvent.click(screen.getByRole('combobox', { name: /Budget/ }));
    await userEvent.click(screen.getByRole('option', { name: 'Personal ORG' }));

    expect(props.onFieldChange).toHaveBeenCalledWith('budget', 'ORG/personal');
  });

  it('reports null when the user picks Default', async () => {
    const props = buildProps({
      budget: budgetGroup(),
      values: { ...baseValues, budget: 'ORG/personal' },
    });
    render(<ScheduledTaskCreateForm {...props} />);

    await userEvent.click(screen.getByRole('combobox', { name: /Budget/ }));
    await userEvent.click(screen.getAllByRole('option')[0]);

    expect(props.onFieldChange).toHaveBeenCalledWith('budget', null);
  });

  it('shows the chosen budget in the field', () => {
    render(
      <ScheduledTaskCreateForm
        {...buildProps({
          budget: budgetGroup(),
          values: { ...baseValues, budget: 'ORG/personal' },
        })}
      />,
    );

    expect(
      screen.getByRole('combobox', { name: 'Budget, Personal ORG' }),
    ).toBeTruthy();
  });

  it('shows a budget the user no longer holds as its raw id and does not offer it', async () => {
    render(
      <ScheduledTaskCreateForm
        {...buildProps({
          budget: budgetGroup(),
          values: { ...baseValues, budget: 'PRJ/old' },
        })}
      />,
    );

    const field = screen.getByRole('combobox', { name: /Budget/ });
    expect(screen.getByText('PRJ/old')).toBeTruthy();
    await userEvent.click(field);
    expect(screen.queryByRole('option', { name: /PRJ\/old/ })).toBeNull();
  });

  it('uses the host wording for the label and the Default option', () => {
    render(
      <ScheduledTaskCreateForm
        {...buildProps({
          budget: budgetGroup({
            labels: {
              label: 'Budget (host)',
              defaultOptionPrefix: '(',
              defaultOptionSuffix: ') Standard',
            },
          }),
        })}
      />,
    );

    expect(
      screen.getByRole('combobox', {
        name: 'Budget (host), (Team A PRJ) Standard',
      }),
    ).toBeTruthy();
  });

  describe('read-only state (the user holds one budget)', () => {
    const readOnlyGroup = (): ScheduledTaskCreateFormBudget =>
      budgetGroup({
        options: [personal],
        defaultBudget: personal,
        isReadOnly: true,
      });
    const renderReadOnly = (budget: string | null) =>
      render(
        <ScheduledTaskCreateForm
          {...buildProps({
            budget: readOnlyGroup(),
            values: { ...baseValues, budget },
          })}
        />,
      );

    it('shows the held budget the task is pinned to instead of a selector', () => {
      renderReadOnly('ORG/personal');

      expect(screen.queryByRole('combobox', { name: /Budget/ })).toBeNull();
      expect(screen.getByRole('group', { name: 'Budget' }).textContent).toBe(
        'Personal ORG',
      );
    });

    it('shows the raw id of a budget the task is pinned to but the user no longer holds', () => {
      renderReadOnly('PRJ/old');

      expect(screen.getByRole('group', { name: 'Budget' }).textContent).toBe(
        'PRJ/old',
      );
    });

    it('shows the Default wording when the task follows Default', () => {
      renderReadOnly(null);

      expect(screen.getByRole('group', { name: 'Budget' }).textContent).toBe(
        'Default (Personal ORG)',
      );
    });
  });

  it('shows the field error under the selector', () => {
    render(
      <ScheduledTaskCreateForm
        {...buildProps({
          budget: budgetGroup(),
          errors: { budget: 'This budget is no longer available.' },
        })}
      />,
    );

    expect(
      screen.getByText('This budget is no longer available.'),
    ).toBeTruthy();
  });

  it('asks before leaving when only the budget changed', async () => {
    const props = buildProps({
      budget: budgetGroup(),
      initialValues: baseValues,
      values: { ...baseValues, budget: 'ORG/personal' },
    });
    render(<ScheduledTaskCreateForm {...props} />);

    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);

    expect(props.onCancel).not.toHaveBeenCalled();
    expect(screen.getByText('Discard unsaved changes?')).toBeTruthy();
  });

  it('leaves at once when the budget equals its initial value', async () => {
    const props = buildProps({
      budget: budgetGroup(),
      initialValues: { ...baseValues, budget: undefined },
      values: { ...baseValues, budget: null },
    });
    render(<ScheduledTaskCreateForm {...props} />);

    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);

    expect(props.onCancel).toHaveBeenCalledOnce();
  });

  describe('while the host loads the default budget', () => {
    const queryCombobox = () =>
      screen.queryByRole('combobox', { name: /Budget/ });

    it('keeps the label real and draws a skeleton announced with the loading label', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          render(
            <ScheduledTaskCreateForm
              {...buildProps({ budget: budgetGroup({ isLoading: true }) })}
            />,
          ),
        settle: ({ rerender }) =>
          rerender(
            <ScheduledTaskCreateForm
              {...buildProps({ budget: budgetGroup() })}
            />,
          ),
        loadingLabel: 'Loading budgets',
        querySettled: queryCombobox,
      });
      expect(
        screen.getByRole('combobox', { name: 'Budget, Default (Team A PRJ)' }),
      ).toBeTruthy();
    });

    describe('read-only group', () => {
      const readOnlyGroup = (
        overrides?: Partial<ScheduledTaskCreateFormBudget>,
      ) =>
        budgetGroup({
          options: [personal],
          defaultBudget: personal,
          isReadOnly: true,
          ...overrides,
        });
      const queryReadOnlyValue = () =>
        screen.queryByRole('group', { name: 'Budget' });

      it('draws the skeleton on the kit timing like the selector does, then shows the value', () => {
        vi.useFakeTimers();

        expectDrawnSkeletonLifecycle({
          renderLoading: () =>
            render(
              <ScheduledTaskCreateForm
                {...buildProps({
                  budget: readOnlyGroup({ isLoading: true }),
                })}
              />,
            ),
          settle: ({ rerender }) =>
            rerender(
              <ScheduledTaskCreateForm
                {...buildProps({ budget: readOnlyGroup() })}
              />,
            ),
          loadingLabel: 'Loading budgets',
          querySettled: queryReadOnlyValue,
        });
        expect(queryReadOnlyValue()?.textContent).toBe(
          'Default (Personal ORG)',
        );
      });

      it('draws no skeleton when the answer arrives within the delay', () => {
        vi.useFakeTimers();

        expectFastLoadWithoutSkeleton({
          renderLoading: () =>
            render(
              <ScheduledTaskCreateForm
                {...buildProps({
                  budget: readOnlyGroup({ isLoading: true }),
                })}
              />,
            ),
          settle: ({ rerender }) =>
            rerender(
              <ScheduledTaskCreateForm
                {...buildProps({ budget: readOnlyGroup() })}
              />,
            ),
          loadingLabel: 'Loading budgets',
          querySettled: queryReadOnlyValue,
        });
      });
    });

    it('announces the host wording of the loading label', () => {
      vi.useFakeTimers();
      const labels = { loadingLabel: 'Loading budgets (host)' };

      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          render(
            <ScheduledTaskCreateForm
              {...buildProps({
                budget: budgetGroup({ isLoading: true, labels }),
              })}
            />,
          ),
        settle: ({ rerender }) =>
          rerender(
            <ScheduledTaskCreateForm
              {...buildProps({ budget: budgetGroup({ labels }) })}
            />,
          ),
        loadingLabel: 'Loading budgets (host)',
        querySettled: queryCombobox,
      });
    });

    it('draws no skeleton when the answer arrives within the delay', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () =>
          render(
            <ScheduledTaskCreateForm
              {...buildProps({ budget: budgetGroup({ isLoading: true }) })}
            />,
          ),
        settle: ({ rerender }) =>
          rerender(
            <ScheduledTaskCreateForm
              {...buildProps({ budget: budgetGroup() })}
            />,
          ),
        loadingLabel: 'Loading budgets',
        querySettled: queryCombobox,
      });
    });

    it('leaves the other fields usable', () => {
      render(
        <ScheduledTaskCreateForm
          {...buildProps({ budget: budgetGroup({ isLoading: true }) })}
        />,
      );

      expect(
        screen.getByRole('button', { name: 'Select Model or Agent' }),
      ).toBeTruthy();
      expect(screen.getByText('Name')).toBeTruthy();
    });
  });
});
