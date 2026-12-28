import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Ref } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DeploymentCreationFormFieldErrors,
  DeploymentCreationFormLabels,
  DeploymentCreationFormProps,
  DeploymentCreationFormValues,
} from '../../../models/deployment-creation-form';
import { MetadataField } from '../../../models/metadata-field';
import { DeploymentCreationForm } from '../DeploymentCreationForm';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  /*
   * Mirrors the kit: the error renders with no role, is linked to the
   * field through `aria-describedby`, and marks the field `aria-invalid`.
   */
  Input: ({
    id,
    value,
    onChange,
    labelProps,
    error,
    placeholder,
    inputRef,
    disabled,
    readOnly,
    onBlur,
    tooltipText,
    caption,
  }: {
    id?: string;
    value?: string;
    onChange?: (v?: string) => void;
    labelProps?: { label?: string };
    error?: string;
    placeholder?: string;
    inputRef?: Ref<HTMLInputElement>;
    disabled?: boolean;
    readOnly?: boolean;
    onBlur?: () => void;
    tooltipText?: string;
    caption?: string;
  }) => (
    <>
      <label>
        {labelProps?.label}
        <input
          ref={inputRef}
          id={id}
          value={value ?? ''}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          onBlur={onBlur}
          title={tooltipText}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange?.(e.target.value)}
        />
      </label>
      {caption && <p>{caption}</p>}
      {error && <span id={`${id}-error`}>{error}</span>}
    </>
  ),
  Textarea: ({
    id,
    value,
    onChange,
    labelProps,
    placeholder,
    error,
    ref,
  }: {
    id?: string;
    value?: string;
    onChange?: (v: string) => void;
    labelProps?: { label?: string; required?: boolean };
    placeholder?: string;
    error?: string;
    ref?: Ref<HTMLTextAreaElement>;
  }) => (
    <>
      <label>
        {labelProps?.label}
        {labelProps?.required && ' *'}
        <textarea
          ref={ref}
          id={id}
          value={value ?? ''}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange?.(e.target.value)}
        />
      </label>
      {error && <span id={`${id}-error`}>{error}</span>}
    </>
  ),
  TagInput: ({
    labelProps,
    placeholder,
    onChange,
    value,
  }: {
    labelProps?: { label?: string };
    placeholder?: string;
    onChange?: (tags: string[]) => void;
    value?: string[];
  }) => (
    <label>
      {labelProps?.label}
      <input
        placeholder={placeholder}
        value={(value ?? []).join(',')}
        onChange={(e) =>
          onChange?.(e.target.value ? e.target.value.split(',') : [])
        }
      />
    </label>
  ),
}));

const labels: DeploymentCreationFormLabels = {
  name: { label: 'Name', placeholder: 'Enter name' },
  description: { label: 'Description', placeholder: 'Describe it' },
  iconUrl: {
    label: 'Avatar',
    addAvatarLabel: 'Add avatar',
    captionText: 'PNG, JPG or SVG (max 1 MB)',
  },
  version: { label: 'Version', placeholder: 'e.g. 1.0.0' },
  topics: { label: 'Topics', placeholder: 'Add a topic' },
  otherLocales: {
    summaryLabel: 'Locales',
    addLabel: 'Add locales',
    editLabel: 'Edit locales',
    popupTitle: 'Add locale',
    addLocaleLabel: 'Add locale',
    languageLabel: 'Language',
    nameLabel: 'Name',
    descriptionLabel: 'About',
    deleteAriaLabel: 'Delete locale',
  },
};

const baseValues: DeploymentCreationFormValues = {
  name: 'My Entity',
  description: '',
  iconUrl: '',
  version: '',
  topics: [],
  otherLocales: [],
};

const renderComponent = (
  valuesOverrides?: Partial<DeploymentCreationFormValues>,
  errors: DeploymentCreationFormFieldErrors = {},
  onChange = vi.fn(),
  onAddAvatarClick = vi.fn(),
  extraProps: Partial<DeploymentCreationFormProps> = {},
) =>
  render(
    <DeploymentCreationForm
      values={{ ...baseValues, ...valuesOverrides }}
      errors={errors}
      onChange={onChange}
      onAddAvatarClick={onAddAvatarClick}
      labels={labels}
      {...extraProps}
    />,
  );

describe('DeploymentCreationForm', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders all shared fields', () => {
    renderComponent();
    expect(screen.getByLabelText('Name')).toBeTruthy();
    expect(screen.getByLabelText('Description')).toBeTruthy();
    expect(screen.getByText('Avatar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add avatar' })).toBeTruthy();
    expect(screen.getByText('PNG, JPG or SVG (max 1 MB)')).toBeTruthy();
    expect(screen.getByLabelText('Version')).toBeTruthy();
    expect(screen.getByLabelText('Topics')).toBeTruthy();
  });

  it('calls onAddAvatarClick when the Add avatar button is clicked', async () => {
    const onAddAvatarClick = vi.fn();
    renderComponent(undefined, {}, vi.fn(), onAddAvatarClick);
    await user.click(screen.getByRole('button', { name: 'Add avatar' }));
    expect(onAddAvatarClick).toHaveBeenCalledOnce();
  });

  it('calls onChange with a name patch when the name input changes', () => {
    const onChange = vi.fn();
    renderComponent(undefined, {}, onChange);
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Updated' },
    });
    expect(onChange).toHaveBeenCalledWith({ name: 'Updated' });
  });

  it('calls onChange with a description patch when the textarea changes', async () => {
    const onChange = vi.fn();
    renderComponent(undefined, {}, onChange);
    await user.type(screen.getByLabelText('Description'), 'x');
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.any(String) }),
    );
  });

  it('surfaces a passed-in name error without validating itself', () => {
    renderComponent(undefined, { name: 'Name is required' });
    const field = screen.getByRole('textbox', {
      name: 'Name',
      description: 'Name is required',
    });
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('renders no error when none is passed', () => {
    renderComponent();
    const field = screen.getByLabelText('Name');
    expect(field.getAttribute('aria-invalid')).toBeNull();
    expect(field.getAttribute('aria-describedby')).toBeNull();
  });

  it('renders only the requested fields, with Name alone on its row', () => {
    renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      fields: [MetadataField.Name, MetadataField.Description],
      availableLocaleOptions: [{ code: 'de', label: 'DE' }],
    });
    expect(screen.getByLabelText('Name')).toBeTruthy();
    expect(screen.getByLabelText('Description')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add avatar' })).toBeNull();
    expect(screen.queryByLabelText('Version')).toBeNull();
    expect(screen.queryByLabelText('Topics')).toBeNull();
    expect(screen.queryByText('Add locales')).toBeNull();
  });

  it('marks Description required, renders a name caption and a disabled Name', () => {
    renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      isDescriptionRequired: true,
      isNameReadOnly: true,
      nameReadOnlyTooltip: 'Name cannot be changed',
      nameCaption: 'Lowercase letters and hyphens',
    });
    expect(screen.getByText('Lowercase letters and hyphens')).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(screen.getByLabelText('Name').title).toBe('Name cannot be changed');
    expect(screen.getByLabelText('Description *')).toBeTruthy();
  });

  it('renders a focusable read-only Version that ignores typing and blur', async () => {
    const onChange = vi.fn();
    const onVersionBlur = vi.fn();
    renderComponent(undefined, {}, onChange, vi.fn(), {
      isVersionReadOnly: true,
      versionReadOnlyTooltip: 'Use Save as new version',
      onVersionBlur,
    });
    const version = screen.getByLabelText('Version') as HTMLInputElement;
    expect(version.readOnly).toBe(true);
    expect(version.disabled).toBe(false);
    expect(version.title).toBe('Use Save as new version');

    await user.click(version);
    await user.keyboard('9');
    await user.tab();

    expect(onChange).not.toHaveBeenCalled();
    expect(onVersionBlur).not.toHaveBeenCalled();
  });

  it('uses the default tooltip for a read-only Version', () => {
    renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      isVersionReadOnly: true,
    });
    expect(screen.getByLabelText('Version').title).toBe(
      'The version is changed with "Save as new version"',
    );
  });

  it('keeps Version editable by default', () => {
    const onChange = vi.fn();
    renderComponent(undefined, {}, onChange);
    const version = screen.getByLabelText('Version') as HTMLInputElement;
    expect(version.readOnly).toBe(false);
    fireEvent.change(version, { target: { value: '2.0.0' } });
    expect(onChange).toHaveBeenCalledWith({ version: '2.0.0' });
  });

  it('surfaces a description error', () => {
    renderComponent(undefined, { description: 'Description is required' });
    const field = screen.getByRole('textbox', {
      name: 'Description',
      description: 'Description is required',
    });
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('moves focus to Description when it is the only field that becomes invalid', () => {
    const { rerender } = renderComponent();
    rerender(
      <DeploymentCreationForm
        values={baseValues}
        errors={{ description: 'Description is required' }}
        onChange={vi.fn()}
        onAddAvatarClick={vi.fn()}
        labels={labels}
      />,
    );
    expect(screen.getByLabelText('Description').matches(':focus')).toBe(true);
  });

  it('moves focus to Name first when Name and Description become invalid together', () => {
    const { rerender } = renderComponent();
    rerender(
      <DeploymentCreationForm
        values={baseValues}
        errors={{ name: 'Name is required', description: 'Required' }}
        onChange={vi.fn()}
        onAddAvatarClick={vi.fn()}
        labels={labels}
      />,
    );
    expect(screen.getByLabelText('Name').matches(':focus')).toBe(true);
  });

  it('falls back to the default tags placeholder when the host omits one', () => {
    renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      labels: { ...labels, topics: { label: 'Tags' } },
    });
    expect(
      screen.getByPlaceholderText('Add tags, comma separated'),
    ).toBeTruthy();
  });

  it('does not move focus when an error appears while the focus request key is unchanged', () => {
    const { rerender } = renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      focusRequestKey: 0,
    });
    rerender(
      <DeploymentCreationForm
        values={baseValues}
        errors={{ name: 'Name is required' }}
        onChange={vi.fn()}
        onAddAvatarClick={vi.fn()}
        labels={labels}
        focusRequestKey={0}
      />,
    );
    expect(screen.getByLabelText('Name').matches(':focus')).toBe(false);
  });

  it('moves focus to the first invalid field each time the focus request key changes', () => {
    const { rerender } = renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      focusRequestKey: 0,
    });
    rerender(
      <DeploymentCreationForm
        values={baseValues}
        errors={{ version: 'Invalid version' }}
        onChange={vi.fn()}
        onAddAvatarClick={vi.fn()}
        labels={labels}
        focusRequestKey={1}
      />,
    );
    expect(screen.getByLabelText('Version').matches(':focus')).toBe(true);
  });

  it('passes the avatar action down to the avatar control', async () => {
    const onClick = vi.fn();
    renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      avatarAction: { label: 'Generate icon', onClick },
    });

    await user.click(screen.getByRole('button', { name: 'Generate icon' }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it('renders no avatar action when the fields exclude Avatar', () => {
    renderComponent(undefined, {}, vi.fn(), vi.fn(), {
      fields: [MetadataField.Name],
      avatarAction: { label: 'Generate icon', onClick: vi.fn() },
    });

    expect(screen.queryByRole('button', { name: 'Generate icon' })).toBeNull();
  });
});
