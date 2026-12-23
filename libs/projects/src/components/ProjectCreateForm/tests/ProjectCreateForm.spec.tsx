import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { AttachmentType, RequestStatus } from '@epam/ai-dial-chat-shared';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cloneElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectCreateFormProps } from '../../../models/project-create-form-props';
import { ContextFileRejection } from '../../../types/context-file-rejection';
import { ProjectNameError } from '../../../types/project-name-error';
import { checkContextFiles } from '../../../utils/context-files';
import { ProjectCreateForm } from '../ProjectCreateForm';

const LIMITS = {
  allowedExtensions: ['csv', 'pdf', 'xlsx'],
  maxFileBytes: 1_048_576,
  maxTotalBytes: 10_485_760,
};

/* Content that passes the form's content check for its extension. */
const SIGNATURES: Record<string, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d],
  xlsx: [0x50, 0x4b, 0x03, 0x04],
};

const makeFile = (name: string, size: number, type = '') => {
  const bytes = new Uint8Array(size).fill(0x61);
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  bytes.set((SIGNATURES[extension] ?? []).slice(0, size));
  return new File([bytes], name, { type });
};

const stageFiles = (files: File[]) =>
  checkContextFiles(files, [], LIMITS).accepted;

const LABELS: ProjectCreateFormProps['labels'] = {
  title: 'New project',
  backLabel: 'Back',
  cancelLabel: 'Cancel',
  createLabel: 'Create',
  nameLabel: 'Name',
  namePlaceholder: 'Enter project name',
  nameErrors: {
    [ProjectNameError.Required]: 'Name is required',
    [ProjectNameError.InvalidCharacters]: 'Name contains invalid characters',
    [ProjectNameError.Reserved]: 'This name is reserved',
    [ProjectNameError.TooLong]: 'Name is too long',
  },
  instructionsLabel: 'Instructions',
  instructionsPlaceholder: 'Explain your reasoning step by step',
  contextLabel: 'Context',
  dropZoneLabel: ({ fromDevice, fileManager }) => (
    <>
      Drag&drop context, upload {cloneElement(fromDevice, {}, 'from device')}
      {fileManager && <> or {cloneElement(fileManager, {}, 'file manager')}</>}
    </>
  ),
  dropZoneAriaLabel: 'Upload context from device',
  dropZoneHint: 'File formats .csv, .pdf and .xlsx (max 1 MB)',
  removeFileLabel: (name) => `Remove ${name}`,
  openFileLabel: (name) => `Preview ${name}`,
  fileRejections: {
    [ContextFileRejection.UnsupportedType]: (name) =>
      `${name}: unsupported file type`,
    [ContextFileRejection.TooLarge]: (name) => `${name}: file is too large`,
    [ContextFileRejection.CapacityExceeded]: (name) =>
      `${name}: not enough capacity`,
    [ContextFileRejection.Duplicate]: (name) => `${name}: already added`,
    [ContextFileRejection.InvalidName]: (name) => `${name}: invalid name`,
  },
  filesAddedStatus: (count) => `${count} files added`,
  fileRemovedStatus: (name) => `${name} removed`,
  creatingStatus: 'Creating project…',
  refinement: { refineWithAiLabel: 'Refine with AI', refineUndoLabel: 'Undo' },
};

vi.mock('@epam/ai-dial-ui-kit/editors', () => ({
  LazyMarkdownEditor: () =>
    Promise.resolve({
      MarkdownEditor: ({
        value,
        onChange,
        id,
        placeholder,
      }: {
        value: string;
        onChange: (value: string) => void;
        id?: string;
        placeholder?: string;
      }) => (
        <textarea
          id={id}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ),
    }),
}));

type FormProps = ProjectCreateFormProps;

const EMPTY_VALUES = { name: '', instructions: '' };

const renderForm = (overrides: Partial<FormProps> = {}) => {
  const props: FormProps = {
    values: EMPTY_VALUES,
    errors: {},
    onFieldChange: vi.fn(),
    contextFiles: [],
    onContextFilesChange: vi.fn(),
    ...LIMITS,
    onBack: vi.fn(),
    onCancel: vi.fn(),
    onSubmit: vi.fn(),
    labels: LABELS,
    ...overrides,
  };
  const utils = render(<ProjectCreateForm {...props} />);
  return { ...utils, props };
};

/*
 * The header and the mobile footer both render the action pair; CSS shows
 * one at a time, so tests act on the first.
 */
const getCreateButton = () =>
  screen.getAllByRole('button', { name: 'Create' })[0];

const getDropzoneInput = () =>
  screen.getByLabelText('Upload context from device') as HTMLInputElement;

/* The kit drop zone links its error text to the file input. */
const getDropzoneError = () => {
  const id = getDropzoneInput().getAttribute('aria-describedby');
  return id ? screen.queryByText((_, element) => element?.id === id) : null;
};

/* Client rejections without `onContextFilesRejected`: the description caption under the drop zone, in the Context section. */
const getRejectionsCaption = () =>
  within(screen.getByRole('region', { name: 'Context' })).queryByText(
    (_, element) =>
      element?.classList.contains('dial-kit-caption-text') ?? false,
  );

/* Kit controls render their own status regions; the form's is the last one. */
const getFormStatus = () => screen.getAllByRole('status').at(-1) as HTMLElement;

describe('ProjectCreateForm', () => {
  describe('header', () => {
    it('renders the title as the page heading', () => {
      renderForm();

      expect(
        screen.getByRole('heading', { level: 1, name: 'New project' }),
      ).toBeTruthy();
    });

    it('disables Create until the name is valid', () => {
      const { rerender, props } = renderForm();
      expect(getCreateButton().hasAttribute('disabled')).toBe(true);

      rerender(
        <ProjectCreateForm
          {...props}
          values={{ ...EMPTY_VALUES, name: 'Handbook' }}
        />,
      );

      expect(getCreateButton().hasAttribute('disabled')).toBe(false);
    });

    it('disables Create while the host reports a name error and re-enables it once cleared', () => {
      const { rerender, props } = renderForm({
        values: { ...EMPTY_VALUES, name: 'Handbook' },
        errors: { name: 'A project with this name already exists' },
      });
      expect(getCreateButton().hasAttribute('disabled')).toBe(true);

      rerender(
        <ProjectCreateForm
          {...props}
          values={{ ...EMPTY_VALUES, name: 'Handbook 2' }}
          errors={{}}
        />,
      );

      expect(getCreateButton().hasAttribute('disabled')).toBe(false);
    });

    it('keeps Create enabled for a read-only name even with a host name error', () => {
      renderForm({
        values: { ...EMPTY_VALUES, name: 'Handbook' },
        errors: { name: 'A project with this name already exists' },
        isNameReadOnly: true,
      });

      expect(getCreateButton().hasAttribute('disabled')).toBe(false);
    });

    it('calls onSubmit when Create is activated on a valid form', async () => {
      const { props } = renderForm({
        values: { ...EMPTY_VALUES, name: 'Handbook' },
      });

      await userEvent.click(getCreateButton());

      expect(props.onSubmit).toHaveBeenCalledOnce();
    });

    it('calls onBack and onCancel from the header actions', async () => {
      const { props } = renderForm();

      await userEvent.click(screen.getByRole('button', { name: 'Back' }));
      await userEvent.click(
        screen.getAllByRole('button', { name: 'Cancel' })[0],
      );

      expect(props.onBack).toHaveBeenCalledOnce();
      expect(props.onCancel).toHaveBeenCalledOnce();
    });

    it('blocks a second submission and announces it while submitting', async () => {
      const { props } = renderForm({
        values: { ...EMPTY_VALUES, name: 'Handbook' },
        isSubmitting: true,
      });

      await userEvent.click(getCreateButton());

      expect(props.onSubmit).not.toHaveBeenCalled();
      expect(getFormStatus().textContent).toBe('Creating project…');
    });
  });

  describe('instructions limit', () => {
    const VALID_NAME = { name: 'Handbook' };

    it('shows an error and disables Create above 32000 characters', async () => {
      renderForm({
        values: { ...VALID_NAME, instructions: 'a'.repeat(32001) },
      });

      expect(
        await screen.findByText('Use 32000 characters or fewer.'),
      ).toBeTruthy();
      expect(getCreateButton().hasAttribute('disabled')).toBe(true);
    });

    it('accepts exactly 32000 characters', () => {
      renderForm({
        values: { ...VALID_NAME, instructions: 'a'.repeat(32000) },
      });

      expect(screen.queryByText('Use 32000 characters or fewer.')).toBeNull();
      expect(getCreateButton().hasAttribute('disabled')).toBe(false);
    });

    it('accepts 100000 code points when configured', () => {
      renderForm({
        instructionsMaxLength: 100000,
        values: {
          ...VALID_NAME,
          instructions: 'a'.repeat(99999) + '\u{1F600}',
        },
      });
      expect(getCreateButton().hasAttribute('disabled')).toBe(false);
    });

    it('uses the configured limit in validation and the error message', async () => {
      renderForm({
        instructionsMaxLength: 100000,
        values: { ...VALID_NAME, instructions: 'a'.repeat(100001) },
      });
      expect(
        await screen.findByText('Use 100000 characters or fewer.'),
      ).toBeTruthy();
      expect(getCreateButton().hasAttribute('disabled')).toBe(true);
    });

    it('uses the host copy for the limit error', async () => {
      renderForm({
        values: { ...VALID_NAME, instructions: 'a'.repeat(32001) },
        labels: {
          ...LABELS,
          instructionsTooLongError: (max) => `Max ${max}`,
        },
      });

      expect(await screen.findByText('Max 32000')).toBeTruthy();
    });
  });

  describe('name', () => {
    it('marks the name field as required', () => {
      renderForm();

      const input = screen.getByRole('textbox', { name: /Name/ });
      expect(input.getAttribute('aria-required')).toBe('true');
      expect(input.getAttribute('placeholder')).toBe('Enter project name');
    });

    it('shows the invalid-characters error after blur, linked to the field', async () => {
      renderForm({ values: { ...EMPTY_VALUES, name: 'Q4/launch' } });
      const input = screen.getByRole('textbox', { name: /Name/ });
      expect(screen.queryByText('Name contains invalid characters')).toBeNull();

      await userEvent.click(input);
      await userEvent.tab();

      const error = screen.getByText('Name contains invalid characters');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe(error.id);
      expect(getCreateButton().hasAttribute('disabled')).toBe(true);
    });

    it('shows a host error as an alert linked to the field and focuses it', () => {
      renderForm({
        values: { ...EMPTY_VALUES, name: 'Handbook' },
        errors: { name: 'A project with this name already exists' },
      });

      const input = screen.getByRole('textbox', { name: /Name/ });
      const alert = screen
        .getAllByRole('alert')
        .find(
          (region) =>
            region.textContent === 'A project with this name already exists',
        );
      const error = within(alert as HTMLElement).getByText(
        'A project with this name already exists',
      );
      expect(input.getAttribute('aria-describedby')).toBe(error.id);
    });

    it('mounts the name and context alert regions empty before any host error', () => {
      const { rerender, props } = renderForm();

      const regions = screen.getAllByRole('alert');
      expect(regions.length).toBeGreaterThanOrEqual(2);
      regions.forEach((region) => expect(region.textContent).toBe(''));

      rerender(
        <ProjectCreateForm
          {...props}
          errors={{ name: 'A project with this name already exists' }}
        />,
      );

      expect(
        regions.some(
          (region) =>
            region.textContent === 'A project with this name already exists',
        ),
      ).toBe(true);
    });

    it('keeps inline name validation out of the alert region', async () => {
      renderForm();
      const input = screen.getByRole('textbox', { name: /Name/ });

      await userEvent.click(input);
      await userEvent.tab();

      screen
        .getAllByRole('alert')
        .forEach((region) => expect(region.textContent).toBe(''));
    });

    it('links the field to the visible inline error, not the empty alert region', async () => {
      renderForm();
      const input = screen.getByRole('textbox', { name: /Name/ });

      await userEvent.click(input);
      await userEvent.tab();

      expect(
        screen.getByRole('textbox', {
          name: /Name/,
          description: 'Name is required',
        }),
      ).toBe(input);
    });

    it('moves focus to Name when the host reports a name error', async () => {
      const { props } = renderForm({
        values: { ...EMPTY_VALUES, name: 'Handbook' },
        errors: { name: 'A project with this name already exists' },
      });

      await userEvent.keyboard('x');

      expect(props.onFieldChange).toHaveBeenCalledWith('name', 'Handbookx');
    });

    it('reports typing through onFieldChange', async () => {
      const { props } = renderForm();

      await userEvent.type(screen.getByRole('textbox', { name: /Name/ }), 'a');

      expect(props.onFieldChange).toHaveBeenCalledWith('name', 'a');
    });

    it('keeps the name editable without a hint by default', () => {
      renderForm({ values: { ...EMPTY_VALUES, name: 'research' } });

      const input = screen.getByRole('textbox', { name: /Name/ });
      expect(input.hasAttribute('readonly')).toBe(false);
      expect(input.hasAttribute('disabled')).toBe(false);
      expect(
        screen.queryByText("The project name can't be changed after creation"),
      ).toBeNull();
    });
  });

  describe('read-only name', () => {
    it('disables the stored name with the default hint linked to it', () => {
      renderForm({
        values: { ...EMPTY_VALUES, name: 'research' },
        isNameReadOnly: true,
      });

      const input = screen.getByRole('textbox', { name: /Name/ });
      const hint = screen.getByText(
        "The project name can't be changed after creation",
      );
      expect((input as HTMLInputElement).value).toBe('research');
      expect(input.hasAttribute('readonly')).toBe(true);
      expect(input.hasAttribute('disabled')).toBe(true);
      expect(input.getAttribute('aria-describedby')).toBe(hint.id);
    });

    it('shows the name lock explanation in a tooltip on hover', async () => {
      renderForm({
        values: { ...EMPTY_VALUES, name: 'research' },
        isNameReadOnly: true,
        labels: { ...LABELS, nameReadOnlyHint: 'This name is permanent' },
      });

      await userEvent.hover(screen.getByRole('textbox', { name: /Name/ }));

      expect((await screen.findByRole('tooltip')).textContent).toBe(
        'This name is permanent',
      );
    });

    it('uses the host hint and links it next to a name error', () => {
      renderForm({
        values: { ...EMPTY_VALUES, name: 'research' },
        errors: { name: 'A project with this name already exists' },
        isNameReadOnly: true,
        labels: { ...LABELS, nameReadOnlyHint: 'Ask the owner to rename it' },
      });

      const input = screen.getByRole('textbox', { name: /Name/ });
      const hint = screen.getByText('Ask the owner to rename it');
      const error = screen.getByText('A project with this name already exists');
      expect(input.getAttribute('aria-describedby')?.split(' ')).toEqual([
        hint.id,
        error.id,
      ]);
    });

    it('never reports typing into a read-only name', async () => {
      const { props } = renderForm({
        values: { ...EMPTY_VALUES, name: 'research' },
        isNameReadOnly: true,
      });

      await userEvent.type(screen.getByRole('textbox', { name: /Name/ }), 'a');
      fireEvent.change(screen.getByRole('textbox', { name: /Name/ }), {
        target: { value: 'renamed' },
      });

      expect(props.onFieldChange).not.toHaveBeenCalledWith(
        'name',
        expect.anything(),
      );
    });
  });

  describe('context files', () => {
    it('adds a file picked through the drop zone upload button', async () => {
      const { props } = renderForm();
      const file = makeFile('tickets.csv', 200, 'text/csv');

      await userEvent.upload(getDropzoneInput(), file);

      expect(props.onContextFilesChange).toHaveBeenCalledWith([
        expect.objectContaining({ name: 'tickets.csv', file }),
      ]);
      await waitFor(() =>
        expect(getFormStatus().textContent).toBe('1 files added'),
      );
    });

    it('limits the pickers to the allowed extensions', () => {
      renderForm();

      expect(getDropzoneInput().getAttribute('accept')).toBe('.csv,.pdf,.xlsx');
    });

    it('adds files picked through the file manager link in the drop zone', async () => {
      const file = makeFile('survey.xlsx', 100);
      const onPickFromFileManager = vi.fn().mockResolvedValue([file]);
      const { props } = renderForm({ onPickFromFileManager });
      const clickInput = vi.spyOn(getDropzoneInput(), 'click');

      await userEvent.click(
        screen.getByRole('button', { name: 'file manager' }),
      );

      await waitFor(() =>
        expect(props.onContextFilesChange).toHaveBeenCalledWith([
          expect.objectContaining({ name: 'survey.xlsx', file }),
        ]),
      );
      expect(clickInput).not.toHaveBeenCalled();
    });

    it('omits the file manager link when the host offers none', () => {
      renderForm();

      expect(screen.getByText('from device')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'file manager' })).toBeNull();
    });

    it('opens the device picker from anywhere on the drop zone, not only the link', async () => {
      renderForm();
      const onInputClick = vi.fn();
      getDropzoneInput().addEventListener('click', onInputClick);

      await userEvent.click(
        screen.getByText('File formats .csv, .pdf and .xlsx (max 1 MB)'),
      );

      expect(onInputClick).toHaveBeenCalledOnce();
    });

    it('lists and announces files the client rejects', async () => {
      const onPickFromFileManager = vi
        .fn()
        .mockResolvedValue([
          makeFile('notes.docx', 10),
          makeFile('big.pdf', 2 * 1_048_576),
        ]);
      const { props } = renderForm({ onPickFromFileManager });

      await userEvent.click(
        screen.getByRole('button', { name: 'file manager' }),
      );

      await waitFor(() =>
        expect(getRejectionsCaption()?.textContent).toBe(
          'notes.docx: unsupported file type\nbig.pdf: file is too large',
        ),
      );
      expect(getDropzoneError()).toBeNull();
      expect(getDropzoneInput().getAttribute('aria-invalid')).not.toBe('true');
      expect(getFormStatus().textContent).toContain(
        'notes.docx: unsupported file type',
      );
      expect(props.onContextFilesChange).not.toHaveBeenCalled();
    });

    it('rejects a file whose content does not match its extension', async () => {
      const { props } = renderForm();
      const ok = new File(['key,value\nk,v\n'], 'ok.csv', { type: 'text/csv' });
      const bad = new File(['this is not a pdf'], 'bad.pdf', {
        type: 'application/pdf',
      });

      await userEvent.upload(getDropzoneInput(), [ok, bad]);

      await waitFor(() =>
        expect(getRejectionsCaption()?.textContent).toBe(
          "bad.pdf: the file content doesn't match its format",
        ),
      );
      expect(props.onContextFilesChange).toHaveBeenCalledTimes(1);
      expect(props.onContextFilesChange).toHaveBeenCalledWith([
        expect.objectContaining({ name: 'ok.csv', file: ok }),
      ]);
      expect(getFormStatus().textContent).toBe(
        "1 files added bad.pdf: the file content doesn't match its format",
      );
    });

    it('uses the host message for a content rejection when one is given', async () => {
      renderForm({
        labels: {
          ...LABELS,
          fileRejections: {
            ...LABELS.fileRejections,
            [ContextFileRejection.InvalidContent]: (name) =>
              `${name} is broken`,
          },
        },
      });

      await userEvent.upload(
        getDropzoneInput(),
        new File(['plain text'], 'survey.xlsx'),
      );

      await waitFor(() =>
        expect(getRejectionsCaption()?.textContent).toBe(
          'survey.xlsx is broken',
        ),
      );
    });

    it('does not count a file rejected for its content against the capacity', async () => {
      const { props } = renderForm({
        contextFiles: stageFiles([makeFile('a.csv', 1_000_000)]),
        maxTotalBytes: 1_500_000,
      });
      const bad = new File(['x'.repeat(400_000)], 'bad.pdf');
      const ok = makeFile('ok.pdf', 400_000);

      await userEvent.upload(getDropzoneInput(), [bad, ok]);

      await waitFor(() =>
        expect(getRejectionsCaption()?.textContent).toBe(
          "bad.pdf: the file content doesn't match its format",
        ),
      );
      expect(props.onContextFilesChange).toHaveBeenCalledWith([
        expect.objectContaining({ name: 'a.csv' }),
        expect.objectContaining({ name: 'ok.pdf' }),
      ]);
    });

    it('keeps the files of a drop made while an earlier one is still being checked', async () => {
      const { props } = renderForm();
      const dropZone = screen.getByText('from device');

      fireEvent.drop(dropZone, {
        dataTransfer: { files: [makeFile('first.csv', 10)], types: ['Files'] },
      });
      fireEvent.drop(dropZone, {
        dataTransfer: { files: [makeFile('second.csv', 10)], types: ['Files'] },
      });

      await waitFor(() =>
        expect(props.onContextFilesChange).toHaveBeenLastCalledWith([
          expect.objectContaining({ name: 'first.csv' }),
          expect.objectContaining({ name: 'second.csv' }),
        ]),
      );
    });

    it('appends a pending check to the list left after a card is removed', async () => {
      const [first, second] = stageFiles([
        makeFile('first.csv', 10),
        makeFile('second.csv', 10),
      ]);
      let resolveRead: (buffer: ArrayBuffer) => void = () => undefined;
      const pending = makeFile('pending.pdf', 10);
      vi.spyOn(pending, 'slice').mockReturnValue({
        arrayBuffer: () =>
          new Promise<ArrayBuffer>((resolve) => {
            resolveRead = resolve;
          }),
      } as Blob);
      const { props, rerender } = renderForm({
        contextFiles: [first, second],
      });

      await userEvent.upload(getDropzoneInput(), pending);
      await userEvent.click(
        screen.getByRole('button', { name: 'Remove first.csv' }),
      );
      expect(props.onContextFilesChange).toHaveBeenLastCalledWith([second]);
      rerender(<ProjectCreateForm {...props} contextFiles={[second]} />);

      resolveRead(new Uint8Array(SIGNATURES.pdf).buffer);

      await waitFor(() =>
        expect(props.onContextFilesChange).toHaveBeenLastCalledWith([
          second,
          expect.objectContaining({ name: 'pending.pdf', file: pending }),
        ]),
      );
    });

    describe('a host error that names a file', () => {
      const MESSAGE = "bad.pdf: the file content doesn't match its format";

      /* The rejected card describes its remove button with the error. */
      const getRemoveDescription = (name: string) => {
        const id = screen
          .getByRole('button', { name: `Remove ${name}` })
          .getAttribute('aria-describedby');
        return id
          ? screen.queryByText((_, element) => element?.id === id)?.textContent
          : undefined;
      };

      it('marks only the named card as rejected and keeps its remove button', () => {
        renderForm({
          contextFiles: stageFiles([
            makeFile('ok.csv', 10),
            makeFile('bad.pdf', 10),
          ]),
          errors: { context: MESSAGE, contextFileName: 'bad.pdf' },
        });

        expect(getRemoveDescription('bad.pdf')).toBe(MESSAGE);
        expect(getRemoveDescription('ok.csv')).toBeUndefined();
        expect(getDropzoneError()?.textContent).toBe(MESSAGE);
      });

      it('marks no card when no file has that name', () => {
        renderForm({
          contextFiles: stageFiles([makeFile('ok.csv', 10)]),
          errors: { context: MESSAGE, contextFileName: 'gone.pdf' },
        });

        expect(getRemoveDescription('ok.csv')).toBeUndefined();
        expect(getDropzoneError()?.textContent).toBe(MESSAGE);
      });

      it('never marks a stored file', () => {
        renderForm({
          contextFiles: [
            {
              id: 'stored:bad.pdf',
              name: 'bad.pdf',
              size: 10,
              contentType: 'application/pdf',
              type: AttachmentType.File,
              status: RequestStatus.Idle,
              isStored: true as const,
            },
          ],
          errors: { context: MESSAGE, contextFileName: 'bad.pdf' },
        });

        expect(getRemoveDescription('bad.pdf')).toBeUndefined();
      });

      it('disables Create while the rejected file is still in the list', () => {
        renderForm({
          values: { name: 'Handbook', instructions: '' },
          contextFiles: stageFiles([makeFile('bad.pdf', 10)]),
          errors: { context: MESSAGE, contextFileName: 'bad.pdf' },
        });

        expect(getCreateButton().hasAttribute('disabled')).toBe(true);
      });

      it('keeps Create enabled for a context error that names no listed file', () => {
        renderForm({
          values: { name: 'Handbook', instructions: '' },
          contextFiles: stageFiles([makeFile('ok.csv', 10)]),
          errors: { context: MESSAGE, contextFileName: 'gone.pdf' },
        });

        expect(getCreateButton().hasAttribute('disabled')).toBe(false);
      });

      it('marks no card once the context error is gone', () => {
        renderForm({
          contextFiles: stageFiles([makeFile('bad.pdf', 10)]),
          errors: { contextFileName: 'bad.pdf' },
        });

        expect(getRemoveDescription('bad.pdf')).toBeUndefined();
      });
    });

    it('rejects a file that would overflow the capacity', async () => {
      const existing = stageFiles([
        makeFile('a.csv', 1_000_000),
        makeFile('b.csv', 1_000_000),
      ]);
      const { props } = renderForm({
        contextFiles: existing,
        maxTotalBytes: 2_500_000,
      });

      await userEvent.upload(getDropzoneInput(), makeFile('c.csv', 800_000));

      await waitFor(() =>
        expect(getRejectionsCaption()?.textContent).toBe(
          'c.csv: not enough capacity',
        ),
      );
      expect(props.onContextFilesChange).not.toHaveBeenCalled();
    });

    it('renders a card per file with a named remove button', async () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      const { props } = renderForm({ contextFiles: files });

      await userEvent.click(
        screen.getByRole('button', { name: 'Remove tickets.csv' }),
      );

      expect(props.onContextFilesChange).toHaveBeenCalledWith([]);
      expect(getFormStatus().textContent).toBe('tickets.csv removed');
    });

    it('reports the activated card id through onContextFileClick', async () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      const onContextFileClick = vi.fn();
      renderForm({ contextFiles: files, onContextFileClick });

      await userEvent.click(
        screen.getByRole('button', { name: 'Preview tickets.csv' }),
      );

      expect(onContextFileClick).toHaveBeenCalledOnce();
      expect(onContextFileClick).toHaveBeenCalledWith(files[0].id);
    });

    it('renders only the card named by selectedContextFileId as selected', () => {
      const files = stageFiles([
        makeFile('tickets.csv', 10),
        makeFile('survey.xlsx', 10),
      ]);
      renderForm({
        contextFiles: files,
        onContextFileClick: vi.fn(),
        selectedContextFileId: files[1].id,
      });

      expect(
        screen
          .getByRole('button', { name: 'Preview survey.xlsx' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
      expect(
        screen
          .getByRole('button', { name: 'Preview tickets.csv' })
          .getAttribute('aria-pressed'),
      ).toBe('false');
    });

    it('does not preview a card when its remove button is activated', async () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      const onContextFileClick = vi.fn();
      const { props } = renderForm({
        contextFiles: files,
        onContextFileClick,
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Remove tickets.csv' }),
      );

      expect(props.onContextFileClick).not.toHaveBeenCalled();
      expect(props.onContextFilesChange).toHaveBeenCalledWith([]);
    });

    it('names a clickable card "Preview" when the host supplies no openFileLabel', () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      const { openFileLabel: omitted, ...labelsWithoutOpen } = LABELS;
      void omitted;
      renderForm({
        contextFiles: files,
        onContextFileClick: vi.fn(),
        labels: labelsWithoutOpen,
      });

      expect(
        screen.getByRole('button', { name: 'Preview tickets.csv' }),
      ).toBeTruthy();
    });

    it('reports the card id through onContextFileDownload without previewing it', async () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      const onContextFileClick = vi.fn();
      const onContextFileDownload = vi.fn();
      renderForm({
        contextFiles: files,
        onContextFileClick,
        onContextFileDownload,
        labels: { ...LABELS, downloadFileLabel: (name) => `Save ${name}` },
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Save tickets.csv' }),
      );

      expect(onContextFileDownload).toHaveBeenCalledOnce();
      expect(onContextFileDownload).toHaveBeenCalledWith(files[0].id);
      expect(onContextFileClick).not.toHaveBeenCalled();
    });

    it('names a card download button "Download" when the host supplies no downloadFileLabel', () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      renderForm({ contextFiles: files, onContextFileDownload: vi.fn() });

      expect(
        screen.getByRole('button', { name: 'Download tickets.csv' }),
      ).toBeTruthy();
    });

    it('shows no card download button when onContextFileDownload is omitted', () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      renderForm({ contextFiles: files, onContextFileClick: vi.fn() });

      expect(
        screen.queryByRole('button', { name: 'Download tickets.csv' }),
      ).toBeNull();
    });

    it('keeps the cards unclickable when onContextFileClick is omitted', () => {
      const files = stageFiles([makeFile('tickets.csv', 10)]);
      renderForm({ contextFiles: files });

      expect(
        screen.queryByRole('button', { name: 'Preview tickets.csv' }),
      ).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Remove tickets.csv' }),
      ).toBeTruthy();
    });

    it('renders a stored file as a removable card', async () => {
      const storedFile = {
        id: 'stored:tickets.csv',
        name: 'tickets.csv',
        size: 2_097_152,
        contentType: 'text/csv',
        type: AttachmentType.File,
        status: RequestStatus.Idle,
        isStored: true as const,
      };
      const { props } = renderForm({
        contextFiles: [storedFile],
        maxTotalBytes: 10_485_760,
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Remove tickets.csv' }),
      );

      expect(props.onContextFilesChange).toHaveBeenCalledWith([]);
    });

    it('shows no capacity meter', () => {
      renderForm({ contextFiles: stageFiles([makeFile('a.csv', 1_048_576)]) });

      expect(screen.queryByRole('meter')).toBeNull();
    });

    it('shows a dropped oversized file as a caption, not as the drop zone error', async () => {
      const { props } = renderForm();
      const big = makeFile('big.pdf', 2 * 1_048_576, 'application/pdf');

      fireEvent.drop(screen.getByText('from device'), {
        dataTransfer: { files: [big], types: ['Files'] },
      });

      await waitFor(() =>
        expect(getRejectionsCaption()?.textContent).toBe(
          'big.pdf: file is too large',
        ),
      );
      expect(getRejectionsCaption()?.className).not.toContain(
        'dial-kit-error-text',
      );
      expect(getDropzoneError()).toBeNull();
      expect(props.onContextFilesChange).not.toHaveBeenCalled();
    });

    it('clears the rejections caption after a file is added', async () => {
      renderForm();

      await userEvent.upload(getDropzoneInput(), makeFile('c.csv', 2_000_000));
      await waitFor(() => expect(getRejectionsCaption()).toBeTruthy());
      await userEvent.upload(getDropzoneInput(), makeFile('d.csv', 10));

      await waitFor(() => expect(getRejectionsCaption()).toBeNull());
    });

    it('keeps a rejection when an unrelated file is removed', async () => {
      const { props } = renderForm({
        contextFiles: stageFiles([makeFile('tickets.csv', 10)]),
      });

      await userEvent.upload(
        getDropzoneInput(),
        makeFile('big.csv', 2_000_000),
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Remove tickets.csv' }),
      );

      expect(props.onContextFilesChange).toHaveBeenCalledWith([]);
      expect(getRejectionsCaption()?.textContent).toBe(
        'big.csv: file is too large',
      );
    });

    it('hands rejections to onContextFilesRejected instead of the drop zone', async () => {
      const onContextFilesRejected = vi.fn();
      const { props } = renderForm({
        contextFiles: stageFiles([makeFile('tickets.csv', 10)]),
        onContextFilesRejected,
      });

      await userEvent.upload(getDropzoneInput(), [
        makeFile('big.csv', 2_000_000),
        makeFile('tickets.csv', 10),
        makeFile('notes.csv', 10),
      ]);

      expect(onContextFilesRejected).toHaveBeenCalledOnce();
      expect(onContextFilesRejected).toHaveBeenCalledWith([
        'big.csv: file is too large',
        expect.stringContaining('tickets.csv'),
      ]);
      expect(getDropzoneError()).toBeNull();
      expect(getRejectionsCaption()).toBeNull();
      expect(getDropzoneInput().getAttribute('aria-invalid')).not.toBe('true');
      expect(getFormStatus().textContent).not.toContain('big.csv');
      expect(props.onContextFilesChange).toHaveBeenCalledWith([
        expect.objectContaining({ name: 'tickets.csv' }),
        expect.objectContaining({ name: 'notes.csv' }),
      ]);
    });

    it('does not call onContextFilesRejected when every file is accepted', async () => {
      const onContextFilesRejected = vi.fn();
      renderForm({ onContextFilesRejected });

      await userEvent.upload(getDropzoneInput(), makeFile('notes.csv', 10));

      expect(onContextFilesRejected).not.toHaveBeenCalled();
    });

    it('shows a host context error as the drop zone error and announces it', () => {
      renderForm({ errors: { context: 'Some files were rejected' } });

      expect(getDropzoneError()?.textContent).toBe('Some files were rejected');

      expect(
        screen
          .getAllByRole('alert')
          .some((region) => region.textContent === 'Some files were rejected'),
      ).toBe(true);
    });
  });

  describe('refinement', () => {
    it('hides Refine with AI when no callback is supplied', () => {
      renderForm();

      expect(
        screen.queryByRole('button', { name: /Refine with AI/ }),
      ).toBeNull();
    });

    it('refines the instructions through onFieldChange', async () => {
      const onRefineInstructions = vi.fn().mockResolvedValue('## Steps');
      const { props } = renderForm({
        values: { ...EMPTY_VALUES, instructions: 'steps' },
        onRefineInstructions,
      });

      await userEvent.click(
        screen.getByRole('button', { name: /Refine with AI/ }),
      );

      await waitFor(() =>
        expect(props.onFieldChange).toHaveBeenCalledWith(
          'instructions',
          '## Steps',
        ),
      );
    });

    it('disables Create while a refinement is pending', async () => {
      const onRefineInstructions = vi.fn(
        () => new Promise<string>(() => undefined),
      );
      renderForm({
        values: { name: 'Handbook', instructions: 'x' },
        onRefineInstructions,
      });

      await userEvent.click(
        screen.getByRole('button', { name: /Refine with AI/ }),
      );

      await waitFor(() =>
        expect(getCreateButton().hasAttribute('disabled')).toBe(true),
      );
    });

    it('renders no description field', () => {
      renderForm();

      expect(screen.queryByLabelText(/Description/)).toBeNull();
    });
  });
});

describe('ProjectCreateForm — layout', () => {
  it('uses no physical-direction utility classes', () => {
    const source = readFileSync(
      join(__dirname, '../ProjectCreateForm.tsx'),
      'utf-8',
    );

    expect(source).not.toMatch(
      /\b(ml|mr|pl|pr|left|right)-\d|text-(left|right)\b|border-[lr]-/,
    );
    expect(source).not.toMatch(/\b(sm|md|lg|xl):/);
  });

  it('labels the Context section with the design label type', () => {
    renderForm({ contextFiles: stageFiles([makeFile('a.csv', 4)]) });

    const context = screen.getByRole('region', { name: 'Context' });
    expect(
      within(context).getByRole('heading', { name: 'Context' }).className,
    ).toContain('dial-tiny-semi-text');
  });

  it('lists Cancel first in the header and Create first in the mobile footer', () => {
    renderForm();

    const names = screen
      .getAllByRole('button', { name: /^(Create|Cancel)$/ })
      .map((button) => button.textContent);

    expect(names).toEqual(['Cancel', 'Create', 'Create', 'Cancel']);
  });

  it('paints the idle drop zone with the layer-raised background', () => {
    const styles = readFileSync(
      join(__dirname, '../ProjectCreateForm.module.scss'),
      'utf-8',
    );

    expect(styles).toMatch(
      /--pcf-dropzone-bg, var\(--bg-layer-raised, #d1dbea\)/,
    );
  });

  it('renders every file card as an item of one list', () => {
    const files = stageFiles([makeFile('a.csv', 1), makeFile('b.csv', 1)]);
    renderForm({ contextFiles: files });

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('wraps the file cards and mirrors the back arrow in RTL', () => {
    const source = readFileSync(
      join(__dirname, '../ProjectCreateForm.tsx'),
      'utf-8',
    );

    expect(source).toContain('flex min-w-0 flex-wrap gap-2');
    expect(source).toContain('rtl:scale-x-[-1]');
  });
});

describe('@epam/ai-dial-projects — library isolation', () => {
  const listSources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === 'tests' ? [] : listSources(path);
      }
      return /\.tsx?$/.test(entry.name) && !entry.name.includes('.spec.')
        ? [path]
        : [];
    });

  it('contains no host integration knowledge in any lib source file', () => {
    const sources = listSources(join(__dirname, '../../..'));
    expect(sources.some((file) => file.endsWith('ProjectCreateForm.tsx'))).toBe(
      true,
    );
    const offenders = sources.filter((file) =>
      /['"`]\/api\/|@epam\/ai-dial-chat-api-client|react-i18next|react-router|useFeatureFlag|server-api|apps\/chat|localStorage|process\.env/.test(
        readFileSync(file, 'utf-8'),
      ),
    );

    expect(offenders).toEqual([]);
  });

  describe('context list layout', () => {
    const getContextList = (): HTMLElement => {
      const list = screen.getAllByRole('list').find((candidate) =>
        within(candidate).queryByRole('button', {
          name: 'Remove tickets.csv',
        }),
      );
      if (!list) throw new Error('Context list not found');
      return list;
    };

    it('keeps the default wrapping flex layout without a host class', () => {
      renderForm({ contextFiles: stageFiles([makeFile('tickets.csv', 10)]) });

      const classes = getContextList().className.split(' ');
      expect(classes).toContain('flex');
      expect(classes).toContain('flex-wrap');
    });

    it('merges styles.contextListClassName over the default layout', () => {
      renderForm({
        contextFiles: stageFiles([makeFile('tickets.csv', 10)]),
        styles: { contextListClassName: 'grid grid-cols-4' },
      });

      const classes = getContextList().className.split(' ');
      expect(classes).toContain('grid');
      expect(classes).toContain('grid-cols-4');
      expect(classes).not.toContain('flex');
    });
  });
});
