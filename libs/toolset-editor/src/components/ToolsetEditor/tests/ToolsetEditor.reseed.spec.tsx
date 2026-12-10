import type { MetadataFormAvatarPicker } from '@epam/ai-dial-builder-form';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolsetEditorProps } from '../../../models/toolset-editor-props';
import type { ToolsetFormData } from '../../../models/toolset-form';
import { getDefaultToolsetForm } from '../../../utils/toolsets';
import { ToolsetEditor } from '../ToolsetEditor';

const avatarPicker: MetadataFormAvatarPicker = {
  bucket: 'bucket',
  FileManagerModal: () => null,
  resolveIconUrl: (url) => url,
  resolveAttachedIconUrl: () => undefined,
  allowedMimeTypes: ['image/png'],
  maxFileSizeBytes: 1024,
};

const TOOLSET_ID = 'toolsets/b/my__1.0.0';
/* A stable stand-in the host passes while the toolset loads. */
const PENDING_FORM = getDefaultToolsetForm();
/* Differs from the placeholder in a Setup field too, which is what the Setup state re-seeds. */
const LOADED_FORM: ToolsetFormData = {
  ...getDefaultToolsetForm(),
  name: 'Loaded toolset',
  endpoint: 'https://mcp.example.com/mcp',
};

const makeProps = (
  props: Partial<ToolsetEditorProps> = {},
): ToolsetEditorProps => ({
  initialForm: PENDING_FORM,
  toolsetId: TOOLSET_ID,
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

describe('ToolsetEditor — re-seeding a loaded toolset', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  /* Restored here rather than in a `finally`: a test that times out never reaches its own cleanup. */
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never reports unsaved changes while the loaded toolset replaces the placeholder', async () => {
    const onDirtyChange = vi.fn();
    const { rerender } = render(
      <ToolsetEditor {...makeProps({ isLoading: true, onDirtyChange })} />,
    );

    rerender(
      <ToolsetEditor
        {...makeProps({ initialForm: LOADED_FORM, onDirtyChange })}
      />,
    );
    await act(async () => undefined);

    expect(screen.getByDisplayValue('Loaded toolset')).toBeTruthy();
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });

  it('lists the tools of the loaded endpoint once, never of the placeholder', async () => {
    const listToolNames = vi.fn().mockResolvedValue(['search']);
    const { rerender } = render(
      <ToolsetEditor {...makeProps({ isLoading: true, listToolNames })} />,
    );

    /* A fast load: the content mounts in the render that receives the loaded form. */
    rerender(
      <ToolsetEditor
        {...makeProps({ initialForm: LOADED_FORM, listToolNames })}
      />,
    );
    await act(async () => undefined);

    expect(screen.getByDisplayValue(LOADED_FORM.endpoint)).toBeTruthy();
    expect(listToolNames).toHaveBeenCalledOnce();
    expect(listToolNames).toHaveBeenCalledWith(TOOLSET_ID);
  });
});
