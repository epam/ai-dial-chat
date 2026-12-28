import { BUILDER_FORM_CLASS } from '@epam/ai-dial-builder-form';
import { RESIZABLE_FIELD_MAX_HEIGHT_CSS_VARIABLE } from '@epam/ai-dial-chat-shared';
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKILL_EDITOR_CLASS } from '../../../constants/public-class-names';
import type {
  SkillEditorFileActions,
  SkillEditorProps,
} from '../../../models/skill-editor-props';
import { SkillFileNodeKind } from '../../../types/skill-file-node-kind';
import { SkillEditor } from '../SkillEditor';

const renderFileNode = (
  file: DialFile,
  onItemClick?: (f: DialFile) => void,
) => (
  <li key={file.path}>
    <button onClick={() => onItemClick?.(file)}>{file.name}</button>
    {file.items?.map((child) => renderFileNode(child, onItemClick))}
  </li>
);

vi.mock('@epam/ai-dial-react-file-manager', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-react-file-manager')>();
  return {
    ...actual,
    DialFoldersTree: (props: ComponentProps<typeof actual.DialFoldersTree>) => (
      <ul role="tree">
        {props.items.map((file) => renderFileNode(file, props.onItemClick))}
      </ul>
    ),
  };
});

vi.mock('@epam/ai-dial-ui-kit', async () => ({
  /* The real live region: a hand-rolled stub would hide its always-mounted markup. */
  ...(await vi
    .importActual<typeof import('@epam/ai-dial-ui-kit')>('@epam/ai-dial-ui-kit')
    .then(({ LiveRegion, LiveRegionElement, LiveRegionPoliteness }) => ({
      LiveRegion,
      LiveRegionElement,
      LiveRegionPoliteness,
    }))),
  ...(await import('./kit-skeleton-mock')).pickKitSkeletonExports(
    await vi.importActual<typeof import('@epam/ai-dial-ui-kit')>(
      '@epam/ai-dial-ui-kit',
    ),
  ),
  ButtonDropdown: ({ label }: { label: ReactNode }) => (
    <button aria-haspopup="menu">{label}</button>
  ),
  DIAL_KIT_ICON_STROKE: 1.5,
  DIAL_ICON_SIZE: { LG: 24, MD: 20, SM: 16 },
  EditorThemes: { dark: 'dark', light: 'light' },
  TextareaResize: { Vertical: 'vertical' },
  TagInput: () => null,
  DialItemType: { File: 'file', Folder: 'folder' },
  FileIcon: () => null,
  Accordion: ({
    title,
    description,
    expanded,
    onToggle,
    children,
  }: {
    title: ReactNode;
    description?: ReactNode;
    expanded?: boolean;
    onToggle?: (expanded: boolean) => void;
    children?: ReactNode;
  }) => (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => onToggle?.(!expanded)}
      >
        {title} {description}
      </button>
      <div inert={!expanded}>{children}</div>
    </div>
  ),
  FileName: ({ name, details }: { name: string; details?: ReactNode }) => (
    <span>
      {name}
      {details}
    </span>
  ),
  CaptionText: ({ text }: { text?: string }) => <span>{text}</span>,
  ErrorText: ({ text, id }: { text?: string; id?: string }) =>
    text ? <span id={id}>{text}</span> : null,
  ErrorMessageNotification: ({
    message,
    action,
  }: {
    message: ReactNode;
    action?: ReactNode;
  }) => (
    <div role="alert">
      {message}
      {action}
    </div>
  ),
  FileDropzone: ({
    label,
    ariaLabel,
    multiple,
    onChange,
  }: {
    label: ReactNode;
    ariaLabel?: string;
    multiple?: boolean;
    onChange: (files: File[]) => void;
  }) => (
    <div>
      <span>{label}</span>
      <input
        type="file"
        multiple={multiple}
        aria-label={ariaLabel}
        onChange={(event) => onChange(Array.from(event.target.files ?? []))}
      />
    </div>
  ),
  GhostButton: ({
    label,
    onClick,
    disabled,
  }: {
    label: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onClick} disabled={disabled}>
      {label}
    </button>
  ),
  NeutralButton: ({
    label,
    onClick,
    disabled,
  }: {
    label: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onClick} disabled={disabled}>
      {label}
    </button>
  ),
  PrimaryButton: ({
    label,
    onClick,
    disabled,
  }: {
    label: ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <button onClick={onClick} disabled={disabled}>
      {label}
    </button>
  ),
  Label: ({
    id,
    htmlFor,
    label,
    required,
  }: {
    id?: string;
    htmlFor?: string;
    label?: ReactNode;
    required?: boolean;
  }) => (
    <label id={id} htmlFor={htmlFor}>
      {label}
      {required && ' *'}
    </label>
  ),
  Input: ({
    id,
    labelProps,
    value,
    onChange,
    error,
    caption,
    disabled,
    readOnly,
    tooltipText,
  }: {
    id?: string;
    labelProps?: { label: ReactNode; required?: boolean };
    value?: string;
    onChange?: (value: string) => void;
    error?: string;
    caption?: string;
    disabled?: boolean;
    readOnly?: boolean;
    tooltipText?: string;
  }) => (
    <label>
      {labelProps?.label}
      {labelProps?.required && ' *'}
      {caption && <span>{caption}</span>}
      <input
        id={id}
        value={value ?? ''}
        disabled={disabled}
        readOnly={readOnly}
        title={tooltipText}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {error && <span>{error}</span>}
    </label>
  ),
  Textarea: ({
    id,
    labelProps,
    value,
    onChange,
    error,
  }: {
    id?: string;
    labelProps?: { label: ReactNode; required?: boolean };
    value?: string;
    onChange?: (value: string) => void;
    error?: string;
  }) => (
    <label>
      {labelProps?.label}
      {labelProps?.required && ' *'}
      <textarea
        id={id}
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {error && <span>{error}</span>}
    </label>
  ),
  Spinner: ({ ariaLabel }: { ariaLabel?: string }) => (
    <div role="status">{ariaLabel}</div>
  ),
  ButtonVariant: { Primary: 'primary', Neutral: 'neutral', Danger: 'danger' },
  ButtonAppearance: { Solid: 'solid', Ghost: 'ghost', Link: 'link' },
  ElementSize: { Small: 'small', Standard: 'standard', Large: 'large' },
  PopupSize: { Sm: 'sm', Md: 'md', Lg: 'lg' },
  Popup: ({
    open,
    header,
    children,
    footer,
    mainButtons,
    onClose,
    closeAriaLabel,
  }: {
    open: boolean;
    header: ReactNode;
    children: ReactNode;
    footer?: ReactNode;
    mainButtons?: {
      label?: ReactNode;
      onClick?: () => void;
      disabled?: boolean;
    }[];
    onClose: () => void;
    closeAriaLabel?: string;
  }) =>
    open ? (
      <div
        role="dialog"
        aria-label={typeof header === 'string' ? header : undefined}
      >
        <h2>{header}</h2>
        <button onClick={onClose}>{closeAriaLabel ?? 'Close'}</button>
        {children}
        {footer}
        {mainButtons?.map((button, index) => (
          <button
            key={index}
            onClick={button.onClick}
            disabled={button.disabled}
          >
            {button.label}
          </button>
        ))}
      </div>
    ) : null,
  GhostIconButton: ({
    icon,
    onClick,
    'aria-label': ariaLabel,
  }: {
    icon: ReactNode;
    onClick?: () => void;
    'aria-label'?: string;
  }) => (
    <button aria-label={ariaLabel} onClick={onClick}>
      {icon}
    </button>
  ),
}));

/* Counts requests for the instructions editor chunk. */
const { mockLoadMarkdownEditorChunk } = vi.hoisted(() => ({
  mockLoadMarkdownEditorChunk: vi.fn(),
}));

vi.mock('@epam/ai-dial-ui-kit/editors', () => ({
  LazyMarkdownEditor: () => {
    mockLoadMarkdownEditorChunk();
    return Promise.resolve({
      MarkdownEditor: ({
        id,
        value,
        onChange,
      }: {
        id?: string;
        value: string;
        onChange: (value: string) => void;
      }) => (
        <textarea
          id={id}
          aria-label="Instructions"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ),
    });
  },
}));

vi.mock('@tabler/icons-react', () => ({
  IconArrowNarrowLeft: () => <svg />,
  IconChevronDown: () => <svg />,
  IconDatabase: () => <svg />,
  IconFileZip: () => <svg />,
  IconFolderPlus: () => <svg />,
  IconPlus: () => <svg />,
  IconTrashX: () => <svg />,
  IconUpload: () => <svg />,
  IconFileText: () => <svg />,
}));

const fileActions: SkillEditorFileActions = {
  validateBatch: vi.fn(async () => ({ results: [], batchErrors: [] })),
  commitBatch: vi.fn(async () => ({})),
  onRemoveNode: vi.fn(),
};

const renderEditor = (props?: Partial<SkillEditorProps>) =>
  render(
    <SkillEditor
      title="Test Skill"
      onBack={vi.fn()}
      files={[]}
      fileActions={fileActions}
      onSubmit={vi.fn()}
      onCancel={vi.fn()}
      {...props}
    />,
  );

describe('SkillEditor', () => {
  it('seeds the fields from initialValues', async () => {
    renderEditor({
      initialValues: {
        name: 'good-morning-breakfast',
        description: 'A morning greeting skill',
        instructions: '# Instructions',
      },
    });

    expect(screen.getByDisplayValue('good-morning-breakfast')).toBeTruthy();
    expect(screen.getByDisplayValue('A morning greeting skill')).toBeTruthy();
    // The Instructions editor is lazy-loaded, so it resolves asynchronously.
    expect(await screen.findByDisplayValue('# Instructions')).toBeTruthy();
  });

  it('updates local state when a field is edited and calls no external API', async () => {
    const user = userEvent.setup({ delay: null });
    const onSubmit = vi.fn();
    renderEditor({ onSubmit });

    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'my-skill');

    expect(screen.getByDisplayValue('my-skill')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('renders host-supplied errors inline', () => {
    renderEditor({ errors: { name: 'A skill with this name already exists' } });

    expect(
      screen.getByText('A skill with this name already exists'),
    ).toBeTruthy();
  });

  it('disables Cancel and Create while submitting', () => {
    /*
     * Both the desktop header and the mobile sticky footer render their own
     * copy of the actions, toggled purely by CSS — both must be disabled.
     */
    renderEditor({ isSubmitting: true });

    for (const button of screen.getAllByRole('button', { name: 'Cancel' })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    for (const button of screen.getAllByRole('button', { name: 'Create' })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('renders submitError in an alert region without clearing field values', () => {
    renderEditor({
      initialValues: { name: 'my-skill' },
      submitError: 'A skill with this name already exists',
    });

    expect(screen.getByRole('alert').textContent).toContain(
      'A skill with this name already exists',
    );
    expect(screen.getByDisplayValue('my-skill')).toBeTruthy();
  });

  it('renders no retry action beside a submitError the host did not mark retryable', () => {
    renderEditor({ submitError: 'A skill with this name already exists' });

    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('offers a retry beside submitError and keeps the typed values for it', async () => {
    const user = userEvent.setup({ delay: null });
    const onRetrySubmit = vi.fn();
    renderEditor({
      initialValues: { name: 'my-skill' },
      submitError: 'The service is temporarily unavailable. Please try again.',
      onRetrySubmit,
    });

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetrySubmit).toHaveBeenCalledOnce();
    expect(screen.getByDisplayValue('my-skill')).toBeTruthy();
  });

  it('submits the current field values', async () => {
    const user = userEvent.setup({ delay: null });
    const onSubmit = vi.fn();
    renderEditor({ onSubmit, initialValues: { name: 'my-skill' } });

    await user.click(screen.getAllByRole('button', { name: 'Create' })[0]);

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'my-skill',
      description: '',
      instructions: '',
    });
  });

  it('calls onCancel when Cancel is clicked', async () => {
    const user = userEvent.setup({ delay: null });
    const onCancel = vi.fn();
    renderEditor({ onCancel });

    await user.click(screen.getAllByRole('button', { name: 'Cancel' })[0]);

    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('shows a retry action when hasLoadError is true', async () => {
    const user = userEvent.setup({ delay: null });
    const onRetry = vi.fn();
    renderEditor({ hasLoadError: true, onRetry });

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('applies an explicit dir override to the root element without reading i18n', () => {
    const { container } = renderEditor({ dir: 'rtl' });

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- dir="rtl" is a plain DOM attribute with no accessible role/text to query
    expect(container.querySelector('[dir="rtl"]')).toBeTruthy();
  });

  it('exposes the Name field via an accessible role so keyboard users can reach it', () => {
    renderEditor();

    /*
     * A field reachable only via getByRole (not getByTestId/querySelector)
     * confirms it carries a real accessible name for keyboard/AT users.
     */
    expect(screen.getByRole('textbox', { name: /Name/ })).toBeTruthy();
  });

  it('renders the Name field disabled when isNameReadOnly is set', () => {
    renderEditor({
      isNameReadOnly: true,
      initialValues: { name: 'good-morning-breakfast' },
    });

    const nameField = screen.getByDisplayValue(
      'good-morning-breakfast',
    ) as HTMLInputElement;
    expect(nameField.disabled).toBe(true);
    expect(nameField.title).toBe(
      "The skill name can't be changed after creation",
    );
  });

  it('calls onDirtyChange(true) on the first edit and onDirtyChange(false) when reverted', async () => {
    const onDirtyChange = vi.fn();
    const user = userEvent.setup({ delay: null });
    renderEditor({
      onDirtyChange,
      initialValues: { name: 'good-morning-breakfast' },
    });

    const nameField = screen.getByDisplayValue('good-morning-breakfast');
    await user.type(nameField, '-v2');
    expect(onDirtyChange).toHaveBeenCalledWith(true);

    onDirtyChange.mockClear();
    await user.clear(nameField);
    await user.type(nameField, 'good-morning-breakfast');
    expect(onDirtyChange).toHaveBeenCalledWith(false);
  });

  it('does not report a transient dirty state when initialValues are reseeded', () => {
    const onDirtyChange = vi.fn();
    const { rerender } = renderEditor({ onDirtyChange });

    onDirtyChange.mockClear();
    rerender(
      <SkillEditor
        title="Test Skill"
        onBack={vi.fn()}
        initialValues={{
          name: 'good-morning-breakfast',
          description: 'A morning greeting skill',
          instructions: '# Instructions',
        }}
        files={[]}
        fileActions={fileActions}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    );

    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it('renders an Instructions error under dir="rtl" with no physical-direction classes', () => {
    /* The root's own dir="rtl" is covered by the dir-override test above. */
    renderEditor({
      dir: 'rtl',
      errors: { instructions: 'Remove the front matter block' },
    });

    const message = screen.getByText('Remove the front matter block');
    expect(message.className).not.toMatch(
      /\b(ml-|mr-|pl-|pr-|left-|right-|text-left|text-right)/,
    );
  });

  it('links the Instructions error to the editor through aria-describedby', async () => {
    const props: SkillEditorProps = {
      title: 'Test Skill',
      onBack: vi.fn(),
      files: [],
      fileActions,
      onSubmit: vi.fn(),
      onCancel: vi.fn(),
    };
    const { rerender } = render(<SkillEditor {...props} />);
    const editor = await screen.findByRole('textbox', { name: 'Instructions' });
    expect(editor.getAttribute('aria-invalid')).toBeNull();

    rerender(
      <SkillEditor
        {...props}
        errors={{ instructions: 'Instructions are required' }}
      />,
    );

    expect(editor.getAttribute('aria-invalid')).toBe('true');
    expect(editor.getAttribute('aria-describedby')).toBe(
      screen.getByText('Instructions are required').id,
    );
  });

  it('reports the full value object when a field is edited', async () => {
    const user = userEvent.setup({ delay: null });
    const onValuesChange = vi.fn();
    renderEditor({
      onValuesChange,
      initialValues: { name: 'my-copy', instructions: '# Body' },
    });

    await user.type(screen.getByRole('textbox', { name: /Description/ }), 'Hi');

    expect(onValuesChange).toHaveBeenLastCalledWith({
      name: 'my-copy',
      description: 'Hi',
      instructions: '# Body',
    });
  });

  it('reports the pasted value when text is pasted into Instructions', async () => {
    const user = userEvent.setup({ delay: null });
    const onValuesChange = vi.fn();
    renderEditor({ onValuesChange });

    const pasted = '---\nname: pdf\n---\n\n# PDF Tools';
    const instructions = await screen.findByRole('textbox', {
      name: /Instructions/,
    });
    await user.click(instructions);
    await user.paste(pasted);

    expect(onValuesChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ instructions: pasted }),
    );
  });

  it('does not report a change when initialValues are reseeded', () => {
    const onValuesChange = vi.fn();
    const { rerender } = renderEditor({ onValuesChange });

    rerender(
      <SkillEditor
        title="Test Skill"
        onBack={vi.fn()}
        initialValues={{
          name: 'good-morning-breakfast',
          description: 'A morning greeting skill',
          instructions: '# Instructions',
        }}
        files={[]}
        fileActions={fileActions}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        onValuesChange={onValuesChange}
      />,
    );

    expect(onValuesChange).not.toHaveBeenCalled();
  });

  it('edits fields normally when no onValuesChange is supplied', async () => {
    const user = userEvent.setup({ delay: null });
    renderEditor();

    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'my-copy');

    expect(screen.getByDisplayValue('my-copy')).toBeTruthy();
  });

  it('renders a conflict message with a working Reload latest control', async () => {
    const onReloadLatest = vi.fn();
    const user = userEvent.setup({ delay: null });
    renderEditor({
      conflict: { message: 'Someone else changed this skill' },
      onReloadLatest,
    });

    expect(screen.getByText('Someone else changed this skill')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Reload latest' }));
    expect(onReloadLatest).toHaveBeenCalledOnce();
  });

  it('starts the mobile Files accordion collapsed so the Instructions editor stays above the fold', () => {
    renderEditor();

    expect(
      screen
        .getByRole('button', { name: 'Editing file SKILL.md' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
  });

  it('names the selected file in the mobile Files summary', async () => {
    const user = userEvent.setup({ delay: null });
    renderEditor({
      files: [
        { path: 'notes.md', name: 'notes.md', kind: SkillFileNodeKind.File },
      ],
    });

    await user.click(screen.getAllByRole('button', { name: 'notes.md' })[0]);

    expect(
      screen.getByRole('button', { name: 'Editing file notes.md' }),
    ).toBeTruthy();
  });

  it('expands the mobile Files accordion once its header is activated', async () => {
    const user = userEvent.setup();
    renderEditor();

    await user.click(
      screen.getByRole('button', { name: 'Editing file SKILL.md' }),
    );

    expect(
      screen
        .getByRole('button', { name: 'Editing file SKILL.md' })
        .getAttribute('aria-expanded'),
    ).toBe('true');
  });
});

/*
 * Walking up to an unlabeled container is the only way to assert a class on it:
 * the element has no role or text of its own, and querying *by* the class would
 * still pass with the class on the wrong node.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- an unlabeled container has no role or text to query, and querying by the class would pass with the class on the wrong node
  from.closest(`.${className}`);

describe('SkillEditor — loading skeleton', () => {
  /* The kit shimmer marks each loading region `aria-busy`; it has no role or text of its own. */
  const getBusyRegions = () =>
    // eslint-disable-next-line testing-library/no-node-access -- see above
    document.querySelectorAll('[aria-busy="true"]');
  /* The editor shell renders its actions in the header and again in the mobile bar; jsdom shows both. */
  const getFirstButton = (name: string) =>
    screen.getAllByRole('button', { name })[0] as HTMLButtonElement;
  const LOAD_ERROR = "Couldn't load this skill. Please try again.";

  beforeEach(() => {
    vi.useFakeTimers();
  });

  /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the title, Back and Cancel live and Create disabled while the skill loads', () => {
    const onBack = vi.fn();
    const onCancel = vi.fn();
    renderEditor({ isLoading: true, onBack, onCancel });

    expect(screen.getByRole('heading', { name: 'Test Skill' })).toBeTruthy();
    expect(screen.queryByRole('tree')).toBeNull();
    expect(screen.queryByRole('textbox', { name: /Name/ })).toBeNull();
    /* The Files pane and the Setup section each hold their own shimmer, so the layout holds. */
    expect(getBusyRegions()).toHaveLength(2);
    expect(getFirstButton('Create').disabled).toBe(true);

    /* `fireEvent`, not `userEvent`: its async wrapper never settles under Vitest fake timers. */
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(getFirstButton('Cancel'));

    expect(onBack).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('requests the instructions editor chunk while the skill loads, before the field renders', () => {
    mockLoadMarkdownEditorChunk.mockClear();
    renderEditor({ isLoading: true });

    expect(screen.queryByRole('textbox', { name: 'Instructions' })).toBeNull();
    expect(mockLoadMarkdownEditorChunk).toHaveBeenCalled();
  });

  it('announces the load once, after the delay, from a region mounted before', () => {
    renderEditor({ isLoading: true });
    const regions = screen.getAllByRole('status');
    expect(screen.queryByText('Loading skill')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getAllByText('Loading skill')).toHaveLength(1);
    expect(regions).toContain(screen.getByText('Loading skill'));
  });

  it('shows the files and the form once the skeleton has had its minimum time', () => {
    const { rerender } = render(editorElement({ isLoading: true }));
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(editorElement({ initialValues: { name: 'loaded-skill' } }));

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByRole('textbox', { name: /Name/ })).toBeNull();

    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByDisplayValue('loaded-skill')).toBeTruthy();
    expect(screen.getAllByRole('tree').length).toBeGreaterThan(0);
    expect(screen.queryByText('Loading skill')).toBeNull();
  });

  it('shows the load error only once the skeleton is gone, keeping Create disabled', () => {
    const { rerender } = render(editorElement({ isLoading: true }));
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(editorElement({ hasLoadError: true }));

    expect(screen.queryByText(LOAD_ERROR)).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText(LOAD_ERROR)).toBeTruthy();
    expect(screen.queryByRole('tree')).toBeNull();
    expect(getFirstButton('Create').disabled).toBe(true);
  });
});

describe('SkillEditor — public class names', () => {
  /*
   * The public class name is this package's styling contract, and a lost class
   * fails silently: the build passes and a host's stylesheet simply stops
   * applying. The root surface carries no role, so the field is located by
   * role first and the assertion walks up to the stamped element.
   */
  it('stamps the root surface', () => {
    renderEditor();

    const nameField = screen.getByRole('textbox', { name: /Name/ });
    expect(closestWithClass(nameField, SKILL_EDITOR_CLASS.root)).toBeTruthy();
  });

  it('emits the same class under RTL', () => {
    renderEditor({ dir: 'rtl' });

    const root = closestWithClass(
      screen.getByRole('textbox', { name: /Name/ }),
      SKILL_EDITOR_CLASS.root,
    );
    expect(root).toBeTruthy();
    expect(root?.getAttribute('dir')).toBe('rtl');
  });
});

describe('SkillEditor — asideData', () => {
  it('renders no side panel by default', () => {
    renderEditor();

    expect(screen.queryByText('quality check')).toBeNull();
  });

  it('renders the host panel next to the form', () => {
    renderEditor({ asideData: <p>quality check</p> });

    expect(screen.getByText('quality check')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /Name/ })).toBeTruthy();
  });

  it('pads the aside section like the Files and selected-file sections', () => {
    renderEditor({ asideData: <p>quality check</p> });

    const section = closestWithClass(
      screen.getByText('quality check'),
      BUILDER_FORM_CLASS.asideSection,
    );
    expect(section?.classList.contains('desktop:px-8')).toBe(true);
    expect(section?.classList.contains('desktop:py-6')).toBe(true);
  });

  it.each([
    ['loading', { isLoading: true }],
    ['a load error', { hasLoadError: true }],
  ])('does not render the panel while %s', (_name, props) => {
    renderEditor({ ...props, asideData: <p>quality check</p> });

    expect(screen.queryByText('quality check')).toBeNull();
  });
});

const editorElement = (props?: Partial<SkillEditorProps>) => (
  <SkillEditor
    title="Test Skill"
    onBack={vi.fn()}
    files={[]}
    fileActions={fileActions}
    onSubmit={vi.fn()}
    onCancel={vi.fn()}
    {...props}
  />
);

const notesFile = {
  path: 'notes.md',
  name: 'notes.md',
  kind: SkillFileNodeKind.File,
};
const guideFile = {
  path: 'guide.md',
  name: 'guide.md',
  kind: SkillFileNodeKind.File,
};
const extraFile = {
  path: 'extra.md',
  name: 'extra.md',
  kind: SkillFileNodeKind.File,
};

describe('SkillEditor — seeding and dirty state', () => {
  it('keeps a local edit across a rerender with the same initialValues and reseeds on a new object with equal content', async () => {
    const user = userEvent.setup({ delay: null });
    const initialValues = { name: 'seeded-name' };
    const { rerender } = render(editorElement({ initialValues }));

    await user.type(screen.getByRole('textbox', { name: /Name/ }), '-edited');
    rerender(editorElement({ initialValues }));

    expect(screen.getByDisplayValue('seeded-name-edited')).toBeTruthy();

    rerender(editorElement({ initialValues: { name: 'seeded-name' } }));

    expect(screen.getByDisplayValue('seeded-name')).toBeTruthy();
    expect(screen.queryByDisplayValue('seeded-name-edited')).toBeNull();
  });

  it('reports a clean editor once, and never dirty, when a dirty editor is reseeded with new values and files', async () => {
    const user = userEvent.setup({ delay: null });
    const onDirtyChange = vi.fn();
    const { rerender } = render(
      editorElement({ onDirtyChange, initialValues: { name: 'first' } }),
    );

    await user.type(screen.getByRole('textbox', { name: /Name/ }), '-x');
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    onDirtyChange.mockClear();
    rerender(
      editorElement({
        onDirtyChange,
        initialValues: { name: 'second' },
        files: [notesFile],
      }),
    );

    expect(onDirtyChange).toHaveBeenCalledOnce();
    expect(onDirtyChange).toHaveBeenCalledWith(false);
  });

  it('derives dirty state from the file set regardless of order and reports each transition once', async () => {
    const user = userEvent.setup({ delay: null });
    const onDirtyChange = vi.fn();
    const initialValues = { name: 'seeded-name' };
    const { rerender } = render(
      editorElement({
        onDirtyChange,
        initialValues,
        files: [guideFile, notesFile],
      }),
    );

    rerender(
      editorElement({
        onDirtyChange,
        initialValues,
        files: [notesFile, guideFile],
      }),
    );
    expect(onDirtyChange).not.toHaveBeenCalled();

    rerender(
      editorElement({
        onDirtyChange,
        initialValues,
        files: [guideFile, notesFile, extraFile],
      }),
    );
    expect(onDirtyChange).toHaveBeenCalledOnce();
    expect(onDirtyChange).toHaveBeenCalledWith(true);

    onDirtyChange.mockClear();
    rerender(
      editorElement({
        onDirtyChange,
        initialValues,
        files: [extraFile, notesFile, guideFile],
      }),
    );
    expect(onDirtyChange).not.toHaveBeenCalled();

    rerender(
      editorElement({
        onDirtyChange,
        initialValues,
        files: [notesFile, guideFile],
      }),
    );
    expect(onDirtyChange).toHaveBeenCalledOnce();
    expect(onDirtyChange).toHaveBeenCalledWith(false);

    onDirtyChange.mockClear();
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'abc');

    expect(onDirtyChange).toHaveBeenCalledOnce();
    expect(onDirtyChange).toHaveBeenCalledWith(true);
  });

  it('keeps working across loading, loaded, load error and loaded again', async () => {
    const user = userEvent.setup({ delay: null });
    const onValuesChange = vi.fn();
    const initialValues = { name: 'seeded-name' };
    const { rerender } = render(
      editorElement({ initialValues, onValuesChange, isLoading: true }),
    );
    expect(screen.queryByRole('textbox', { name: /Name/ })).toBeNull();

    rerender(editorElement({ initialValues, onValuesChange }));
    expect(screen.getByDisplayValue('seeded-name')).toBeTruthy();

    rerender(
      editorElement({ initialValues, onValuesChange, hasLoadError: true }),
    );
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /Name/ })).toBeNull();

    rerender(editorElement({ initialValues, onValuesChange }));
    expect(screen.getByDisplayValue('seeded-name')).toBeTruthy();

    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'x');

    expect(onValuesChange).toHaveBeenLastCalledWith({
      name: 'seeded-namex',
      description: '',
      instructions: '',
    });
  });

  it('caps the Instructions editor height when the form appears after loading', async () => {
    const { rerender } = render(editorElement({ isLoading: true }));
    rerender(editorElement());

    const editor = await screen.findByRole('textbox', {
      name: 'Instructions',
    });

    expect(readHeightCap(editor)).not.toBe('');
  });
});

/** The height cap `useAvailableHeightCap` wrote on the nearest ancestor of `element`. */
const readHeightCap = (element: HTMLElement): string => {
  for (
    let node: HTMLElement | null = element;
    node;
    // eslint-disable-next-line testing-library/no-node-access -- the cap is a custom property on the editor's role-less wrapper
    node = node.parentElement
  ) {
    const cap = node.style.getPropertyValue(
      RESIZABLE_FIELD_MAX_HEIGHT_CSS_VARIABLE,
    );
    if (cap) return cap;
  }
  return '';
};

const ROOT_COLOR_VARS: Record<string, string> = {
  title: '--se-title-color',
  helperText: '--se-helper-text-color',
  refineActionText: '--se-refine-action-text',
  refineErrorText: '--se-refine-error-text',
  filesCardBackground: '--se-files-card-bg',
  filesCardBorder: '--se-files-card-border',
  folderRowBorder: '--se-folder-row-border',
  folderRowHoverBackground: '--se-folder-row-hover-bg',
  dropOverlayIcon: '--se-drop-overlay-icon',
};

/* The root surface has no role, so it is found from the Name field, as in the public class name cases. */
const rootStyle = (): CSSStyleDeclaration => {
  const root = closestWithClass(
    screen.getByRole('textbox', { name: /Name/ }),
    SKILL_EDITOR_CLASS.root,
  ) as HTMLElement;
  return root.style;
};

describe('SkillEditor — styles', () => {
  it('maps every root color to its CSS variable and gives the Files heading its typography', () => {
    const colors: Record<string, string> = Object.fromEntries(
      Object.keys(ROOT_COLOR_VARS).map((field, index) => [
        field,
        `#00000${index}`,
      ]),
    );
    const { unmount: unmountThemed } = renderEditor({ styles: { colors } });

    const themedStyle = rootStyle();
    Object.entries(ROOT_COLOR_VARS).forEach(([field, cssVar]) => {
      expect(themedStyle.getPropertyValue(cssVar)).toBe(colors[field]);
    });
    unmountThemed();

    const { unmount: unmountDefault } = renderEditor();

    const defaultStyle = rootStyle();
    Object.values(ROOT_COLOR_VARS).forEach((cssVar) => {
      expect(defaultStyle.getPropertyValue(cssVar)).toBe('');
    });
    const defaultHeadings = screen.getAllByText('Files');
    expect(defaultHeadings).toHaveLength(2);
    defaultHeadings.forEach((heading) => {
      expect(heading.className).toContain('dial-body-semi-text');
      expect(heading.className).toMatch(/(?:^|\s)_title_/);
    });
    unmountDefault();

    renderEditor({ styles: { typography: { titleClassName: 'host-title' } } });

    const hostHeadings = screen.getAllByText('Files');
    expect(hostHeadings).toHaveLength(2);
    hostHeadings.forEach((heading) => {
      expect(heading.className).toContain('host-title');
      expect(heading.className).toMatch(/(?:^|\s)_title_/);
      expect(heading.className).not.toContain('dial-body-semi-text');
    });
  });
});
