import type { MetadataFormAvatarPicker } from '@epam/ai-dial-builder-form';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolsetEditorProps } from '../../../models/toolset-editor-props';
import type { ToolsetFormData } from '../../../models/toolset-form';
import { getDefaultToolsetForm } from '../../../utils/toolsets';
import { ToolsetEditor } from '../ToolsetEditor';

/* The Setup form has its own specs; here it only has to show when the content does. */
vi.mock('../../SettingsForm/SettingsForm', () => ({
  SettingsForm: () => <p>settings form</p>,
}));

const avatarPicker: MetadataFormAvatarPicker = {
  bucket: 'bucket',
  FileManagerModal: () => null,
  resolveIconUrl: (url) => url,
  resolveAttachedIconUrl: () => undefined,
  allowedMimeTypes: ['image/png'],
  maxFileSizeBytes: 1024,
};

/* A stable stand-in the host passes while the toolset loads. */
const PENDING_FORM = getDefaultToolsetForm();
const LOADED_FORM: ToolsetFormData = {
  ...getDefaultToolsetForm(),
  name: 'Loaded toolset',
};

const makeProps = (
  props: Partial<ToolsetEditorProps> = {},
): ToolsetEditorProps => ({
  initialForm: PENDING_FORM,
  toolsetId: 'toolsets/b/my__1.0.0',
  onPersist: vi.fn(),
  onPostSaveLogin: vi.fn(),
  onToolsetsChanged: vi.fn(),
  onSaveSuccess: vi.fn(),
  onSaveComplete: vi.fn(),
  onBack: vi.fn(),
  authActions: { login: vi.fn(), logout: vi.fn(), fetchAuthSettings: vi.fn() },
  onOAuthLogin: vi.fn(),
  onNotifySuccess: vi.fn(),
  onNotifyError: vi.fn(),
  avatarPicker,
  availableLocaleOptions: [],
  ...props,
});

/* The editor shell renders its actions in the header and again in the mobile bar; jsdom shows both. */
const getFirstButton = (name: string) =>
  screen.getAllByRole('button', { name })[0] as HTMLButtonElement;

/* The kit shimmer marks each loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  document.querySelectorAll('[aria-busy="true"]');

describe('ToolsetEditor loading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the title, Back and Cancel live and Save disabled while the toolset loads', () => {
    const onBack = vi.fn();
    render(<ToolsetEditor {...makeProps({ isLoading: true, onBack })} />);

    expect(screen.getByRole('heading', { name: 'Edit toolset' })).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(2);
    expect(screen.queryByRole('textbox', { name: /Name/ })).toBeNull();
    expect(screen.queryByText('settings form')).toBeNull();
    expect(getFirstButton('Save').disabled).toBe(true);

    /* `fireEvent`, not `userEvent`: its async wrapper never settles under Vitest fake timers. */
    fireEvent.click(screen.getByRole('button', { name: 'Back to catalog' }));
    fireEvent.click(getFirstButton('Cancel'));

    expect(onBack).toHaveBeenCalledTimes(2);
  });

  it('announces the load once, after the delay, from a region mounted before', () => {
    render(<ToolsetEditor {...makeProps({ isLoading: true })} />);
    const regions = screen.getAllByRole('status');
    expect(screen.queryByText('Loading toolset')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getAllByText('Loading toolset')).toHaveLength(1);
    expect(regions).toContain(screen.getByText('Loading toolset'));
  });

  it('shows the loaded toolset once the skeleton has had its minimum time', () => {
    const { rerender } = render(
      <ToolsetEditor {...makeProps({ isLoading: true })} />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<ToolsetEditor {...makeProps({ initialForm: LOADED_FORM })} />);

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByDisplayValue('Loaded toolset')).toBeNull();

    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByDisplayValue('Loaded toolset')).toBeTruthy();
    expect(screen.getByText('settings form')).toBeTruthy();
    expect(screen.queryByText('Loading toolset')).toBeNull();
  });

  it('takes a translated loading announcement through the layout labels', () => {
    render(
      <ToolsetEditor
        {...makeProps({
          isLoading: true,
          labels: { layout: { loadingLabel: 'Toolset wird geladen' } },
        })}
      />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('Toolset wird geladen')).toBeTruthy();
  });
});
