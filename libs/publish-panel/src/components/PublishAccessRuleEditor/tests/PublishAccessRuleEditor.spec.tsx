import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicationRuleFunction } from '../../../models/publish';
import { PublishAccessRuleEditor } from '../PublishAccessRuleEditor';

const isDisabled = (element: Element): boolean =>
  (element as HTMLButtonElement | HTMLSelectElement | HTMLInputElement)
    .disabled === true;

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const real = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return {
    ...real,
    Select: ({
      options,
      value,
      onChange,
      id,
      labelProps,
      placeholder,
      disabled,
      error,
    }: {
      options: { value: string; label: string }[];
      value?: string;
      onChange?: (v: string) => void;
      id?: string;
      labelProps?: { label?: string };
      placeholder?: string;
      disabled?: boolean;
      error?: string;
    }) => (
      <>
        <select
          id={id}
          aria-label={labelProps?.label}
          value={value ?? ''}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.value)}
        >
          <option value="" disabled hidden>
            {placeholder}
          </option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {error && <span role="alert">{error}</span>}
      </>
    ),
    /*
     * Mirrors the real TagInput: fully controlled through `value`, committing
     * the typed text on Enter or comma. The parent's trim/dedup/cap logic is
     * exercised the same way it would be against the real component, rather
     * than firing onChange per keystroke.
     */
    TagInput: ({
      labelProps,
      placeholder,
      onChange,
      value,
      disabled,
      error,
    }: {
      labelProps?: { label?: string };
      placeholder?: string;
      onChange?: (tags: string[]) => void;
      value?: string[];
      disabled?: boolean;
      error?: string;
    }) => {
      const [text, setText] = useState('');
      const commit = () => {
        if (!text.trim()) return;
        setText('');
        onChange?.([...(value ?? []), text]);
      };
      return (
        <label>
          {labelProps?.label}
          <input
            placeholder={placeholder}
            disabled={disabled}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                commit();
              }
            }}
          />
          {error && <span role="alert">{error}</span>}
        </label>
      );
    },
  };
});

const sourceOptions = ['title', 'role', 'dial_roles'];

const renderEditor = (
  props?: Partial<Parameters<typeof PublishAccessRuleEditor>[0]>,
) => {
  const onSave = vi.fn();
  const onCancel = vi.fn();
  const utils = render(
    <PublishAccessRuleEditor
      sourceOptions={sourceOptions}
      onSave={onSave}
      onCancel={onCancel}
      {...props}
    />,
  );
  return { onSave, onCancel, ...utils };
};

describe('PublishAccessRuleEditor', () => {
  it('applies picker color overrides through the styles contract', () => {
    renderEditor({
      styles: {
        colors: {
          selectBorder: '#123456',
          selectBorderHover: '#234567',
          selectBorderFocus: '#345678',
          selectBorderOpen: '#456789',
        },
      },
    });

    const dialog = screen.getByRole('group', { name: 'Add access rule' });
    expect(dialog.style.getPropertyValue('--pare-select-border')).toBe(
      '#123456',
    );
    expect(dialog.style.getPropertyValue('--pare-select-border-hover')).toBe(
      '#234567',
    );
    expect(dialog.style.getPropertyValue('--pare-select-border-focus')).toBe(
      '#345678',
    );
    expect(dialog.style.getPropertyValue('--pare-select-border-open')).toBe(
      '#456789',
    );
  });

  it('disables only Save with isSaveDisabled, keeping Cancel usable', async () => {
    const { onCancel } = renderEditor({ isSaveDisabled: true });

    expect(isDisabled(screen.getByRole('button', { name: 'Save' }))).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('keeps Save enabled with no source selected, and shows a required-field error instead of saving', async () => {
    const { onSave } = renderEditor();
    expect(isDisabled(screen.getByRole('button', { name: 'Save' }))).toBe(
      false,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(
      screen.getAllByText('This field is required.').length,
    ).toBeGreaterThan(0);
  });

  it('keeps Save enabled with zero targets under CONTAIN, and shows a targets error instead of saving', async () => {
    const { onSave } = renderEditor();
    await userEvent.selectOptions(screen.getByLabelText('Source'), 'role');
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'CONTAIN');
    expect(isDisabled(screen.getByRole('button', { name: 'Save' }))).toBe(
      false,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Add at least one target.')).toBeTruthy();
  });

  it('trims targets and saves the rule with combined OR targets', async () => {
    const { onSave } = renderEditor();
    await userEvent.selectOptions(screen.getByLabelText('Source'), 'role');
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'CONTAIN');
    await userEvent.type(screen.getByLabelText('Targets'), '  engineering ,');
    await userEvent.type(screen.getByLabelText('Targets'), 'support{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith({
      source: 'role',
      function: PublicationRuleFunction.Contain,
      targets: ['engineering', 'support'],
    });
  });

  it('rejects an exact-duplicate target and keeps the single tag', async () => {
    const { onSave } = renderEditor();
    await userEvent.selectOptions(screen.getByLabelText('Source'), 'role');
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'CONTAIN');
    await userEvent.type(screen.getByLabelText('Targets'), 'engineering,');
    await userEvent.type(screen.getByLabelText('Targets'), 'engineering,');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith({
      source: 'role',
      function: PublicationRuleFunction.Contain,
      targets: ['engineering'],
    });
  });

  it('accepts a valid regex and saves it as the single target', async () => {
    const { onSave } = renderEditor();
    await userEvent.selectOptions(
      screen.getByLabelText('Source'),
      'dial_roles',
    );
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'REGEX');
    await userEvent.type(screen.getByLabelText('Pattern'), '^eng-.*$');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith({
      source: 'dial_roles',
      function: PublicationRuleFunction.Regex,
      targets: ['^eng-.*$'],
    });
  });

  it('shows an inline error for an invalid regex and links the error via aria-describedby', async () => {
    renderEditor();
    await userEvent.selectOptions(
      screen.getByLabelText('Source'),
      'dial_roles',
    );
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'REGEX');
    const patternInput = screen.getByLabelText('Pattern');
    await userEvent.type(patternInput, '(unclosed');

    const describedBy = patternInput.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(screen.getByText('Enter a valid regular expression.').id).toBe(
      describedBy,
    );
  });

  it('treats an empty/whitespace-only regex as invalid and does not save', async () => {
    const { onSave } = renderEditor();
    await userEvent.selectOptions(
      screen.getByLabelText('Source'),
      'dial_roles',
    );
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'REGEX');
    await userEvent.type(screen.getByLabelText('Pattern'), '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).not.toHaveBeenCalled();
    expect(
      screen.getByLabelText('Pattern').getAttribute('aria-describedby'),
    ).toBe(screen.getByText('Enter a valid regular expression.').id);
  });

  it('rejects a regex pattern longer than 200 characters', async () => {
    renderEditor();
    await userEvent.selectOptions(
      screen.getByLabelText('Source'),
      'dial_roles',
    );
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'REGEX');
    fireEvent.change(screen.getByLabelText('Pattern'), {
      target: { value: 'a'.repeat(201) },
    });

    expect(
      screen.getByLabelText('Pattern').getAttribute('aria-describedby'),
    ).toBe(screen.getByText('Enter a valid regular expression.').id);
  });

  it('clears the pattern state when switching from REGEX to CONTAIN', async () => {
    renderEditor();
    await userEvent.selectOptions(
      screen.getByLabelText('Source'),
      'dial_roles',
    );
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'REGEX');
    await userEvent.type(screen.getByLabelText('Pattern'), '^eng-.*$');

    await userEvent.selectOptions(screen.getByLabelText('Function'), 'CONTAIN');

    expect(screen.queryByLabelText('Pattern')).toBeNull();
    expect((screen.getByLabelText('Targets') as HTMLInputElement).value).toBe(
      '',
    );
  });

  it('disables every control when disabled is true', () => {
    renderEditor({ disabled: true });
    expect(isDisabled(screen.getByLabelText('Source'))).toBe(true);
    expect(isDisabled(screen.getByLabelText('Function'))).toBe(true);
    expect(isDisabled(screen.getByRole('button', { name: 'Save' }))).toBe(true);
    expect(isDisabled(screen.getByRole('button', { name: 'Cancel' }))).toBe(
      true,
    );
  });

  it('blocks adding a target once maxTargets is reached', async () => {
    const { onSave } = renderEditor({ maxTargets: 2 });
    await userEvent.selectOptions(screen.getByLabelText('Source'), 'role');
    await userEvent.selectOptions(screen.getByLabelText('Function'), 'CONTAIN');
    await userEvent.type(screen.getByLabelText('Targets'), 'one,');
    await userEvent.type(screen.getByLabelText('Targets'), 'two,');
    await userEvent.type(screen.getByLabelText('Targets'), 'three,');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith({
      source: 'role',
      function: PublicationRuleFunction.Contain,
      targets: ['one', 'two'],
    });
  });

  it('calls onCancel via the Cancel button', async () => {
    const { onCancel } = renderEditor();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('cancels the in-progress rule on Escape', () => {
    const { onCancel } = renderEditor();
    fireEvent.keyDown(screen.getByRole('group', { name: 'Add access rule' }), {
      key: 'Escape',
    });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('Escape stops propagation so a host-level Escape listener does not also fire', () => {
    const hostKeyDownHandler = vi.fn();
    document.addEventListener('keydown', hostKeyDownHandler);
    try {
      renderEditor();
      fireEvent.keyDown(
        screen.getByRole('group', { name: 'Add access rule' }),
        { key: 'Escape' },
      );
      expect(hostKeyDownHandler).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', hostKeyDownHandler);
    }
  });

  it('renders inline as a named group without modal semantics on desktop', () => {
    renderEditor();
    const group = screen.getByRole('group', { name: 'Add access rule' });
    expect(group.getAttribute('aria-modal')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves focus into the editor when it opens', () => {
    renderEditor();
    expect(
      screen.getByRole('group', { name: 'Add access rule' }).matches(':focus'),
    ).toBe(true);
  });
});

describe('PublishAccessRuleEditor — mobile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubMobileViewport = () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('max-width'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  };

  it('opens in a bottom sheet named by dialogAriaLabel', () => {
    stubMobileViewport();
    renderEditor();
    expect(
      screen.getByRole('dialog', { name: 'Add access rule' }),
    ).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Add access rule' })).toBeNull();
  });

  it('applies the mobile background override on the sheet', () => {
    stubMobileViewport();
    renderEditor({ styles: { colors: { mobileBackground: '#abcdef' } } });
    const sheet = screen.getByRole('dialog', { name: 'Add access rule' });
    expect(sheet.style.getPropertyValue('--pare-mobile-bg')).toBe('#abcdef');
  });

  it('calls onCancel when the sheet is dismissed with Escape', async () => {
    stubMobileViewport();
    const { onCancel } = renderEditor();
    await userEvent.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalled();
  });
});
