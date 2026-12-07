import { MetadataGenerationIconEntityType } from '@epam/ai-dial-chat-api-client';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorI18nKeys } from '../../../constants/translation-keys';
import { generateIcon } from '../../../server-api/metadata-generation.api';
import { useIsIconGenerationAvailable } from '../../useTextRefinementCallback';
import { useIconGeneration } from '../useIconGeneration';

vi.mock('../../../server-api/metadata-generation.api', () => ({
  generateIcon: vi.fn(),
}));
vi.mock('../../useTextRefinementCallback', () => ({
  useIsIconGenerationAvailable: vi.fn(),
}));

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

interface Props {
  isNameBlank?: boolean;
  isDisabled?: boolean;
  entityType?: MetadataGenerationIconEntityType;
}

describe('useIconGeneration', () => {
  const onGenerated = vi.fn();
  const getInputs = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(useIsIconGenerationAvailable).mockReturnValue(true);
    getInputs.mockReturnValue({
      name: 'Travel Helper',
      description: 'Helps with travel.',
      topics: ['travel'],
    });
    vi.mocked(generateIcon).mockResolvedValue('files/b/icon.svg');
  });

  const setup = () =>
    renderHook(
      ({
        isNameBlank = false,
        isDisabled = false,
        entityType = MetadataGenerationIconEntityType.Application,
      }: Props) =>
        useIconGeneration({
          entityType,
          getInputs,
          onGenerated,
          isNameBlank,
          isDisabled,
        }),
      { initialProps: {} as Props },
    );

  it('is unavailable while icon generation is unavailable', () => {
    vi.mocked(useIsIconGenerationAvailable).mockReturnValue(false);

    expect(setup().result.current).toBeUndefined();
  });

  it('offers the translated action while available', () => {
    const { result } = setup();

    expect(result.current).toMatchObject({
      label: EditorI18nKeys.GenerateIconButtonLabel,
      pendingLabel: EditorI18nKeys.GenerateIconPending,
      isPending: false,
      isDisabled: false,
    });
    expect(result.current?.errorMessage).toBeUndefined();
    expect(result.current?.statusAnnouncement).toBeUndefined();
  });

  it('generates from the values at click time and applies the icon', async () => {
    const { result } = setup();
    getInputs.mockReturnValue({ name: 'Renamed', topics: [] });

    await act(async () => result.current?.onClick());

    expect(generateIcon).toHaveBeenCalledWith(
      'application',
      'Renamed',
      undefined,
      [],
      expect.any(AbortSignal),
    );
    expect(onGenerated).toHaveBeenCalledWith('files/b/icon.svg');
    expect(result.current?.statusAnnouncement).toBe(
      EditorI18nKeys.GenerateIconSuccess,
    );
  });

  it('sends the current description when there is one', async () => {
    const { result } = setup();

    await act(async () => result.current?.onClick());

    expect(generateIcon).toHaveBeenCalledWith(
      'application',
      'Travel Helper',
      'Helps with travel.',
      ['travel'],
      expect.any(AbortSignal),
    );
  });

  it('is pending while the request runs', async () => {
    const pending = deferred<string>();
    vi.mocked(generateIcon).mockReturnValue(pending.promise);
    const { result } = setup();

    act(() => result.current?.onClick());

    expect(result.current?.isPending).toBe(true);
    await act(async () => pending.resolve('files/b/icon.svg'));
    expect(result.current?.isPending).toBe(false);
  });

  it('keeps the icon and shows the error when the request fails, then retries', async () => {
    vi.mocked(generateIcon).mockRejectedValueOnce(new Error('boom'));
    const { result } = setup();

    await act(async () => result.current?.onClick());

    expect(onGenerated).not.toHaveBeenCalled();
    expect(result.current?.errorMessage).toBe(EditorI18nKeys.GenerateIconError);
    expect(result.current?.isDisabled).toBe(false);

    await act(async () => result.current?.onClick());

    expect(onGenerated).toHaveBeenCalledWith('files/b/icon.svg');
    expect(result.current?.errorMessage).toBeUndefined();
  });

  it('is disabled while the Name is blank and while the editor saves', () => {
    const { result, rerender } = setup();

    rerender({ isNameBlank: true });
    expect(result.current?.isDisabled).toBe(true);

    rerender({ isDisabled: true });
    expect(result.current?.isDisabled).toBe(true);

    rerender({});
    expect(result.current?.isDisabled).toBe(false);
  });

  it('aborts the request on unmount and applies nothing', async () => {
    const pending = deferred<string>();
    vi.mocked(generateIcon).mockReturnValue(pending.promise);
    const { result, unmount } = setup();
    act(() => result.current?.onClick());
    const signal = vi.mocked(generateIcon).mock.calls[0][4];

    unmount();
    await act(async () => pending.resolve('files/b/icon.svg'));

    expect(signal.aborted).toBe(true);
    expect(onGenerated).not.toHaveBeenCalled();
  });

  it('aborts the request when the entity type changes', async () => {
    const pending = deferred<string>();
    vi.mocked(generateIcon).mockReturnValue(pending.promise);
    const { result, rerender } = setup();
    act(() => result.current?.onClick());
    const signal = vi.mocked(generateIcon).mock.calls[0][4];

    rerender({ entityType: MetadataGenerationIconEntityType.Toolset });
    await act(async () => pending.resolve('files/b/icon.svg'));

    expect(signal.aborted).toBe(true);
    expect(onGenerated).not.toHaveBeenCalled();
  });

  it('lets a newer request supersede an older one', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    vi.mocked(generateIcon)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result } = setup();
    act(() => result.current?.onClick());
    act(() => result.current?.onClick());

    await act(async () => second.resolve('files/b/second.svg'));
    await act(async () => first.resolve('files/b/first.svg'));

    expect(onGenerated).toHaveBeenCalledOnce();
    expect(onGenerated).toHaveBeenCalledWith('files/b/second.svg');
  });

  it('keeps the same action object across re-renders with unchanged state', () => {
    const { result, rerender } = setup();
    const first = result.current;

    rerender({});

    expect(result.current).toBe(first);
  });
});
