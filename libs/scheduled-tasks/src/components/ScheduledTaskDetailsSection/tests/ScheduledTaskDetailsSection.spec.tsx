import { BudgetOptionIcon } from '@epam/ai-dial-chat-shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ScheduledTaskDetailsSectionProps } from '../../../models/scheduled-task-details-section-props';
import { ScheduledTaskDetailsSection } from '../ScheduledTaskDetailsSection';

const labels: ScheduledTaskDetailsSectionProps['labels'] = {
  descriptionLabel: 'Description',
  modelLabel: 'Model or Agent',
  repeatsLabel: 'Repeats',
  activeWindowLabel: 'Active',
  completedFieldLabel: 'Status',
};

const renderSection = (props?: Partial<ScheduledTaskDetailsSectionProps>) =>
  render(<ScheduledTaskDetailsSection labels={labels} {...props} />);

describe('ScheduledTaskDetailsSection', () => {
  it('renders every provided field with its label and value', () => {
    renderSection({
      description: 'Summarize the news',
      modelLabel: 'GPT-4o',
      repeatsLabel: 'Every Monday 12:00',
      activeWindowLabel: 'Aug 1, 2026 – Dec 31, 2026',
    });

    expect(screen.getByText('Description')).toBeTruthy();
    expect(screen.getByText('Summarize the news')).toBeTruthy();
    expect(screen.getByText('Model or Agent')).toBeTruthy();
    expect(screen.getByText('GPT-4o')).toBeTruthy();
    expect(screen.getByText('Repeats')).toBeTruthy();
    expect(screen.getByText('Every Monday 12:00')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('Aug 1, 2026 – Dec 31, 2026')).toBeTruthy();
  });

  it('omits fields whose value is not supplied', () => {
    renderSection({ description: 'Summarize the news' });

    expect(screen.getByText('Description')).toBeTruthy();
    expect(screen.queryByText('Model or Agent')).toBeNull();
    expect(screen.queryByText('Repeats')).toBeNull();
    expect(screen.queryByText('Active')).toBeNull();
  });

  it('preserves the description line breaks and wraps long unbroken values', () => {
    renderSection({ description: 'a'.repeat(600) });

    const value = screen.getByText('a'.repeat(600));
    expect(value.className).toContain('whitespace-pre-wrap');
    expect(value.className).toContain('wrap-anywhere');
    expect(value.className).not.toContain('break-all');
  });

  it('drops blank lines around the description but keeps its inner line breaks', () => {
    renderSection({ description: '\n\nFirst line\nSecond line\n\n' });

    /*
     * getByText collapses whitespace for matching; textContent is the
     * pre-wrap text actually rendered.
     */
    expect(screen.getByText('First line Second line').textContent).toBe(
      'First line\nSecond line',
    );
  });

  it('omits a whitespace-only description', () => {
    renderSection({ description: ' \n\n ' });

    expect(screen.queryByText('Description')).toBeNull();
  });

  it('renders the description at the same field step as the other values', () => {
    renderSection({
      description: 'Summarize the news',
      modelLabel: 'GPT-4o',
      fieldValueClassName: 'dial-body-text',
    });

    expect(screen.getByText('Summarize the news').className).toContain(
      'dial-body-text',
    );
    expect(screen.getByText('GPT-4o').className).toContain('dial-body-text');
  });

  it('lets every field group shrink below its content width', () => {
    renderSection({
      description: 'Summarize the news',
      modelLabel: 'GPT-4o',
      repeatsLabel: 'Every Monday 12:00',
      activeWindowLabel: 'Aug 1, 2026 – Dec 31, 2026',
      completedLabel: 'Completed',
    });

    const groups = screen
      .getAllByText(/Description|Model or Agent|Repeats|Active|Status/)
      // eslint-disable-next-line testing-library/no-node-access -- verifying the group's CSS classes (flex shrink), which carry no accessible role of their own
      .map((label) => label.parentElement);
    for (const group of groups) {
      expect(group?.className).toContain('min-w-0');
    }
  });

  describe('budget row', () => {
    it('shows the label and the budget title with its cost object', () => {
      renderSection({
        repeatsLabel: 'Daily at 09:00',
        budget: {
          title: 'Personal',
          costObject: 'ORG',
          icon: BudgetOptionIcon.Tinted,
          iconTint: { background: '#d6edf9', foreground: '#1d4ed8' },
        },
      });

      expect(screen.getByText('Budget')).toBeTruthy();
      expect(screen.getByText('Personal')).toBeTruthy();
      expect(screen.getByText('ORG')).toBeTruthy();
    });

    it('wraps the Default budget in the host prefix and suffix', () => {
      renderSection({
        budget: {
          title: 'Team A',
          costObject: 'PRJ',
          icon: BudgetOptionIcon.Neutral,
          prefix: 'Default (',
          suffix: ')',
        },
      });

      expect(screen.getByText('Team A').parentElement?.textContent).toBe(
        'Default (Team A PRJ)',
      );
    });

    it('shows a raw id without a cost object', () => {
      renderSection({ budget: { title: 'PRJ/old' } });

      expect(screen.getByText('PRJ/old')).toBeTruthy();
    });

    it('uses the host label for the field', () => {
      renderSection({
        labels: { ...labels, budgetLabel: 'Budget (host)' },
        budget: { title: 'Personal' },
      });

      expect(screen.getByText('Budget (host)')).toBeTruthy();
      expect(screen.queryByText('Budget')).toBeNull();
    });

    it('is absent without a budget', () => {
      renderSection({ repeatsLabel: 'Daily at 09:00' });

      expect(screen.queryByText('Budget')).toBeNull();
    });

    it('comes after the Repeats row and before the activity window', () => {
      renderSection({
        repeatsLabel: 'Daily at 09:00',
        activeWindowLabel: 'Aug 1 – Dec 31',
        budget: { title: 'Personal' },
      });

      const order = ['Repeats', 'Budget', 'Active'].map((text) =>
        screen.getByText(text),
      );
      expect(
        order[0].compareDocumentPosition(order[1]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        order[1].compareDocumentPosition(order[2]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });
});
