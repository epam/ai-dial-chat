import type { DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationSetupHandle } from '../../../models/application-editor';
import { useApplicationPreview } from '../useApplicationPreview';

const VALUES: DeploymentCreationFormValues = {
  name: 'My app',
  description: '',
  iconUrl: '',
  version: '1.0.0',
  topics: [],
  otherLocales: [],
};

const mockSetIsSaving = vi.fn();
const mockStartPreview = vi.fn();

const renderPreview = (handle: ApplicationSetupHandle | null) => {
  const setupRef = { current: handle };
  return renderHook(
    ({ values }: { values: DeploymentCreationFormValues }) =>
      useApplicationPreview({
        setupRef,
        metadata: { values },
        setIsSaving: mockSetIsSaving,
      }),
    { initialProps: { values: VALUES } },
  );
};

const addButton = (name: string, isVisible = false) => {
  const button = document.createElement('button');
  button.textContent = name;
  document.body.append(button);
  if (isVisible) {
    vi.spyOn(button, 'getClientRects').mockReturnValue([
      {},
    ] as unknown as DOMRectList);
  }
  return button;
};

describe('useApplicationPreview', () => {
  const handle: ApplicationSetupHandle = {
    save: vi.fn(),
    startPreview: mockStartPreview,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockStartPreview.mockResolvedValue(undefined);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('does nothing when the Setup has no preview to start', async () => {
    const { result } = renderPreview({ save: vi.fn() });

    await act(async () => result.current.handlePreviewStart());

    expect(mockSetIsSaving).not.toHaveBeenCalled();
    expect(result.current.isPreviewing).toBe(false);
  });

  it('saves for the preview while busy, then shows the preview', async () => {
    const { result } = renderPreview(handle);

    await act(async () => result.current.handlePreviewStart());

    expect(mockStartPreview).toHaveBeenCalledWith(VALUES);
    expect(mockSetIsSaving).toHaveBeenNthCalledWith(1, true);
    expect(mockSetIsSaving).toHaveBeenNthCalledWith(2, false);
    expect(result.current.isPreviewing).toBe(true);
  });

  it('stays in the editor and clears the busy flag when the preview save fails', async () => {
    mockStartPreview.mockRejectedValue(new Error('save failed'));
    const { result } = renderPreview(handle);

    await act(async () => result.current.handlePreviewStart());

    expect(result.current.isPreviewing).toBe(false);
    expect(mockSetIsSaving).toHaveBeenLastCalledWith(false);
  });

  it('returns focus to the visible Preview button when the preview closes', async () => {
    const { result } = renderPreview(handle);
    const hidden = addButton('header');
    const visible = addButton('mobile', true);
    result.current.registerPreviewButton(hidden);
    result.current.registerPreviewButton(visible);
    await act(async () => result.current.handlePreviewStart());

    act(() => result.current.handleExitPreview());

    expect(result.current.isPreviewing).toBe(false);
    expect(visible.matches(':focus')).toBe(true);
  });

  it('falls back to the first Preview button when none has a layout box', async () => {
    const { result } = renderPreview(handle);
    const first = addButton('header');
    result.current.registerPreviewButton(first);
    result.current.registerPreviewButton(addButton('mobile'));
    await act(async () => result.current.handlePreviewStart());

    act(() => result.current.handleExitPreview());

    expect(first.matches(':focus')).toBe(true);
  });

  it('does not focus a Preview button whose registration was cleaned up', async () => {
    const { result } = renderPreview(handle);
    const removed = addButton('removed', true);
    const kept = addButton('kept');
    const cleanup = result.current.registerPreviewButton(removed);
    result.current.registerPreviewButton(kept);
    cleanup?.();
    await act(async () => result.current.handlePreviewStart());

    act(() => result.current.handleExitPreview());

    expect(kept.matches(':focus')).toBe(true);
  });

  it('increments the reset key', () => {
    const { result } = renderPreview(handle);

    act(() => result.current.handlePreviewReset());
    act(() => result.current.handlePreviewReset());

    expect(result.current.previewResetKey).toBe(2);
  });

  it('keeps the reset, exit and registration handlers stable', () => {
    const { result, rerender } = renderPreview(handle);
    const first = result.current;

    rerender({ values: { ...VALUES, name: 'Renamed' } });

    expect(result.current.handlePreviewReset).toBe(first.handlePreviewReset);
    expect(result.current.handleExitPreview).toBe(first.handleExitPreview);
    expect(result.current.registerPreviewButton).toBe(
      first.registerPreviewButton,
    );
  });
});
