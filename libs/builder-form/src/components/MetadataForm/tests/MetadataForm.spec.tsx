import type { AttachResult } from '@epam/ai-dial-chat-shared';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Ref } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeploymentCreationFormValues } from '../../../models/deployment-creation-form';
import { MetadataField } from '../../../models/metadata-field';
import type {
  MetadataFormAvatarPicker,
  MetadataFormProps,
} from '../../../models/metadata-form-props';
import { MetadataForm } from '../MetadataForm';

/* Set per-test; read at click time by the AvatarPickerModal stub below. */
const mockAttachResult = {
  value: { files: [], folderPaths: [] } as unknown as AttachResult,
};

vi.mock('../../AvatarPickerModal/AvatarPickerModal', () => ({
  AvatarPickerModal: ({
    isOpen,
    onAttach,
  }: {
    isOpen: boolean;
    onAttach: (result: AttachResult) => void;
  }) =>
    isOpen ? (
      <button type="button" onClick={() => onAttach(mockAttachResult.value)}>
        attach-avatar
      </button>
    ) : null,
}));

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
    onBlur,
    labelProps,
    error,
    placeholder,
    inputRef,
    readOnly,
    tooltipText,
  }: {
    id?: string;
    value?: string;
    onChange?: (v?: string) => void;
    onBlur?: () => void;
    readOnly?: boolean;
    tooltipText?: string;
    labelProps?: { label?: string };
    error?: string;
    placeholder?: string;
    inputRef?: Ref<HTMLInputElement>;
  }) => (
    <>
      <label>
        {labelProps?.label}
        <input
          ref={inputRef}
          id={id}
          value={value ?? ''}
          placeholder={placeholder}
          readOnly={readOnly}
          title={tooltipText}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => onChange?.(e.target.value)}
          onBlur={onBlur}
        />
      </label>
      {error && <span id={`${id}-error`}>{error}</span>}
    </>
  ),
  Textarea: ({
    id,
    value,
    onChange,
    labelProps,
    placeholder,
  }: {
    id?: string;
    value?: string;
    onChange?: (v: string) => void;
    labelProps?: { label?: string };
    placeholder?: string;
  }) => (
    <label>
      {labelProps?.label}
      <textarea
        id={id}
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => onChange?.(e.target.value)}
      />
    </label>
  ),
}));

const values: DeploymentCreationFormValues = {
  name: 'My entity',
  version: '1.0.0',
  iconUrl: '',
  description: '',
  topics: [],
  otherLocales: [],
};

const localeOptions = [{ code: 'de', label: 'DE' }];

const makeAvatarPicker = (
  overrides?: Partial<MetadataFormAvatarPicker>,
): MetadataFormAvatarPicker => ({
  bucket: 'bucket',
  FileManagerModal: () => null,
  resolveIconUrl: (url) => url,
  resolveAttachedIconUrl: () => undefined,
  allowedMimeTypes: ['image/png'],
  maxFileSizeBytes: 1024,
  ...overrides,
});

const renderForm = (props: Partial<MetadataFormProps> = {}) =>
  render(
    <MetadataForm
      values={values}
      errors={{}}
      onChange={vi.fn()}
      avatarPicker={makeAvatarPicker()}
      {...props}
    />,
  );

describe('MetadataForm', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders every metadata field with the English default labels', () => {
    renderForm({ availableLocaleOptions: localeOptions });
    expect(screen.getByRole('button', { name: 'Add avatar' })).toBeTruthy();
    expect(screen.getByLabelText('Name')).toBeTruthy();
    expect(screen.getByLabelText('Version')).toBeTruthy();
    expect(screen.getByLabelText('Description')).toBeTruthy();
    expect(screen.getByText('Add locales')).toBeTruthy();
    expect(screen.getByLabelText('Tags')).toBeTruthy();
    expect(
      screen.getByPlaceholderText('Add tags, comma separated'),
    ).toBeTruthy();
  });

  it('renders only Name and Description for a prompt-style editor without avatar wiring', () => {
    renderForm({
      fields: [MetadataField.Name, MetadataField.Description],
      avatarPicker: undefined,
      availableLocaleOptions: localeOptions,
    });
    expect(screen.getByLabelText('Name')).toBeTruthy();
    expect(screen.getByLabelText('Description')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add avatar' })).toBeNull();
    expect(screen.queryByLabelText('Version')).toBeNull();
    expect(screen.queryByLabelText('Tags')).toBeNull();
    expect(screen.queryByText('Add locales')).toBeNull();
  });

  it('hides the avatar field when the host supplies no avatar picker', () => {
    renderForm({ avatarPicker: undefined });
    expect(screen.queryByRole('button', { name: 'Add avatar' })).toBeNull();
    expect(screen.getByLabelText('Name')).toBeTruthy();
  });

  it('uses host-supplied form labels instead of the defaults', () => {
    renderForm({
      labels: {
        form: {
          name: { label: 'Toolset name' },
          description: { label: 'About' },
          iconUrl: {
            label: 'Icon',
            addAvatarLabel: 'Add icon',
            captionText: 'PNG only',
          },
          version: { label: 'Toolset version' },
          topics: { label: 'Toolset tags' },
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
        },
      },
    });
    expect(screen.getByLabelText('Toolset name')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add icon' })).toBeTruthy();
  });

  it('shows the name error supplied by the host', () => {
    renderForm({ errors: { name: 'Name is required' } });
    const field = screen.getByRole('textbox', {
      name: 'Name',
      description: 'Name is required',
    });
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  it('reports field edits and blur events to the host', () => {
    const onChange = vi.fn();
    const onNameBlur = vi.fn();
    const onVersionBlur = vi.fn();
    renderForm({ onChange, onNameBlur, onVersionBlur });

    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Renamed' },
    });
    fireEvent.blur(screen.getByLabelText('Name'));
    fireEvent.blur(screen.getByLabelText('Version'));

    expect(onChange).toHaveBeenCalledWith({ name: 'Renamed' });
    expect(onNameBlur).toHaveBeenCalled();
    expect(onVersionBlur).toHaveBeenCalled();
  });

  it('forwards a read-only Version and its tooltip to the field', () => {
    const onVersionBlur = vi.fn();
    renderForm({
      isVersionReadOnly: true,
      versionReadOnlyTooltip: 'Locked while editing',
      onVersionBlur,
    });
    const version = screen.getByLabelText('Version') as HTMLInputElement;
    expect(version.readOnly).toBe(true);
    expect(version.title).toBe('Locked while editing');
    fireEvent.blur(version);
    expect(onVersionBlur).not.toHaveBeenCalled();
  });

  it('stores the icon URL the host resolves for a picked file and closes the picker', async () => {
    const onChange = vi.fn();
    const resolveAttachedIconUrl = vi.fn(() => 'files/bucket/icon.png');
    renderForm({
      onChange,
      avatarPicker: makeAvatarPicker({ resolveAttachedIconUrl }),
    });

    await user.click(screen.getByRole('button', { name: 'Add avatar' }));
    await user.click(screen.getByRole('button', { name: 'attach-avatar' }));

    expect(resolveAttachedIconUrl).toHaveBeenCalledWith(mockAttachResult.value);
    expect(onChange).toHaveBeenCalledWith({
      iconUrl: 'files/bucket/icon.png',
    });
    expect(screen.queryByRole('button', { name: 'attach-avatar' })).toBeNull();
  });

  it('leaves the icon unchanged when the host resolves no URL for the picked file', async () => {
    const onChange = vi.fn();
    renderForm({ onChange });

    await user.click(screen.getByRole('button', { name: 'Add avatar' }));
    await user.click(screen.getByRole('button', { name: 'attach-avatar' }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it('lets the host wrap the Description textarea and label it through the field id', () => {
    renderForm({
      fields: [MetadataField.Name, MetadataField.Description],
      renderDescription: (textarea, fieldId) => (
        <div>
          <label htmlFor={fieldId}>Skill description</label>
          <button type="button">Refine</button>
          {textarea}
        </div>
      ),
    });

    expect(screen.getByLabelText('Skill description')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refine' })).toBeTruthy();
    expect(screen.queryByLabelText('Description')).toBeNull();
  });

  describe('avatar generation', () => {
    const deferred = () => {
      let resolve!: (value: string) => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<string>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
    const generateButton = () =>
      screen.getByRole<HTMLButtonElement>('button', { name: 'Generate icon' });

    it('calls the host with the current values and applies the returned icon', async () => {
      const onChange = vi.fn();
      const onGenerate = vi.fn().mockResolvedValue('files/b/icon.png');
      renderForm({ onChange, avatarGeneration: { onGenerate } });

      await user.click(generateButton());

      expect(onGenerate).toHaveBeenCalledWith(values, expect.any(AbortSignal));
      await waitFor(() =>
        expect(onChange).toHaveBeenCalledWith({ iconUrl: 'files/b/icon.png' }),
      );
      expect(screen.getByRole('status').textContent).toBe('Icon generated');
    });

    it('shows the pending state with a busy preview and a usable avatar picker', async () => {
      const pending = deferred();
      const { container } = renderForm({
        avatarGeneration: { onGenerate: () => pending.promise },
      });

      await user.click(generateButton());

      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Generating icon',
        }).disabled,
      ).toBe(true);
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Add avatar' })
          .disabled,
      ).toBe(false);
      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- the preview box has no role
      expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
      await act(async () => pending.resolve('files/b/icon.png'));
    });

    it('keeps the icon and links the error text to the action when generation fails', async () => {
      const onChange = vi.fn();
      renderForm({
        onChange,
        avatarGeneration: {
          onGenerate: vi.fn().mockRejectedValue(new Error('down')),
        },
      });

      await user.click(generateButton());

      const error = await screen.findByText(
        'Could not generate the icon. Please try again.',
      );
      expect(generateButton().getAttribute('aria-describedby')).toBe(error.id);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('keeps an avatar picked while the request runs and drops the generated one', async () => {
      const pending = deferred();
      const onChange = vi.fn();
      const avatarGeneration = { onGenerate: () => pending.promise };
      const { rerender } = renderForm({ onChange, avatarGeneration });
      await user.click(generateButton());

      rerender(
        <MetadataForm
          values={{ ...values, iconUrl: 'files/bucket/picked.png' }}
          errors={{}}
          onChange={onChange}
          avatarPicker={makeAvatarPicker()}
          avatarGeneration={avatarGeneration}
        />,
      );
      await act(async () => pending.resolve('files/b/generated.png'));

      expect(onChange).not.toHaveBeenCalled();
      expect(generateButton().disabled).toBe(false);
      expect(screen.getByRole('status').textContent).toBe('');
    });

    it('clears the error once the icon changes from elsewhere', async () => {
      const avatarGeneration = {
        onGenerate: vi.fn().mockRejectedValue(new Error('down')),
      };
      const { rerender } = renderForm({ avatarGeneration });
      await user.click(generateButton());
      await screen.findByText('Could not generate the icon. Please try again.');

      rerender(
        <MetadataForm
          values={{ ...values, iconUrl: 'files/bucket/picked.png' }}
          errors={{}}
          onChange={vi.fn()}
          avatarPicker={makeAvatarPicker()}
          avatarGeneration={avatarGeneration}
        />,
      );

      expect(
        screen.queryByText('Could not generate the icon. Please try again.'),
      ).toBeNull();
    });

    it('disables the action while the Name is blank or the host disables it', () => {
      const { rerender } = renderForm({
        values: { ...values, name: '  ' },
        avatarGeneration: { onGenerate: vi.fn() },
      });
      expect(generateButton().disabled).toBe(true);

      rerender(
        <MetadataForm
          values={values}
          errors={{}}
          onChange={vi.fn()}
          avatarPicker={makeAvatarPicker()}
          avatarGeneration={{ onGenerate: vi.fn(), isDisabled: true }}
        />,
      );
      expect(generateButton().disabled).toBe(true);
    });

    it('uses the host labels', () => {
      renderForm({
        avatarGeneration: {
          onGenerate: vi.fn(),
          labels: { generateLabel: 'Icon erzeugen' },
        },
      });

      expect(
        screen.getByRole('button', { name: 'Icon erzeugen' }),
      ).toBeTruthy();
    });

    it('cancels a running request and drops its result when the host removes the wiring', async () => {
      const first = deferred();
      const onChange = vi.fn();
      const onGenerate = vi.fn().mockReturnValueOnce(first.promise);
      const { rerender } = renderForm({
        onChange,
        avatarGeneration: { onGenerate },
      });
      await user.click(generateButton());
      const [, firstSignal] = onGenerate.mock.calls[0];

      rerender(
        <MetadataForm
          values={values}
          errors={{}}
          onChange={onChange}
          avatarPicker={makeAvatarPicker()}
        />,
      );
      expect((firstSignal as AbortSignal).aborted).toBe(true);
      await act(async () => first.resolve('files/b/late.png'));
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: /Generat/ })).toBeNull();
    });

    it('cancels a running request and drops its result when the host disables the action', async () => {
      const pending = deferred();
      const onChange = vi.fn();
      const onGenerate = vi.fn().mockReturnValueOnce(pending.promise);
      const { rerender } = renderForm({
        onChange,
        avatarGeneration: { onGenerate },
      });
      await user.click(generateButton());

      rerender(
        <MetadataForm
          values={values}
          errors={{}}
          onChange={onChange}
          avatarPicker={makeAvatarPicker()}
          avatarGeneration={{ onGenerate, isDisabled: true }}
        />,
      );

      expect((onGenerate.mock.calls[0][1] as AbortSignal).aborted).toBe(true);
      await act(async () => pending.resolve('files/b/late.png'));
      expect(onChange).not.toHaveBeenCalled();
      expect(generateButton().disabled).toBe(true);
    });

    it('cancels a running request on unmount', async () => {
      const onGenerate = vi.fn(() => new Promise<string>(() => undefined));
      const { unmount } = renderForm({ avatarGeneration: { onGenerate } });
      await user.click(generateButton());

      unmount();

      expect((onGenerate.mock.calls[0] as unknown[])[1]).toHaveProperty(
        'aborted',
        true,
      );
    });

    it('renders no action without an avatar picker', () => {
      renderForm({
        avatarPicker: undefined,
        avatarGeneration: { onGenerate: vi.fn() },
      });

      expect(
        screen.queryByRole('button', { name: 'Generate icon' }),
      ).toBeNull();
    });

    it('renders no action when the fields exclude Avatar', () => {
      renderForm({
        fields: [MetadataField.Name, MetadataField.Description],
        avatarGeneration: { onGenerate: vi.fn() },
      });

      expect(
        screen.queryByRole('button', { name: 'Generate icon' }),
      ).toBeNull();
    });

    it('renders the Avatar field as before without generation wiring', () => {
      renderForm();

      expect(
        screen.getAllByRole('button', { name: /avatar|icon/i }),
      ).toHaveLength(1);
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('uses logical spacing and wraps the action under the preview', () => {
      renderForm({ avatarGeneration: { onGenerate: vi.fn() } });

      const row =
        // eslint-disable-next-line testing-library/no-node-access -- layout classes have no role
        generateButton().parentElement;
      expect(row?.className).toContain('flex-wrap');
      expect(row?.className).toContain('gap-1');
      expect(row?.outerHTML).not.toMatch(/\b(?:ml|mr|pl|pr)-\d/);
    });
  });
});
