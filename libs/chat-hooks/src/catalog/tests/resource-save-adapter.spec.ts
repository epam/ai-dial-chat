import { describe, expect, it, vi } from 'vitest';
import {
  ResourceSaveError,
  isResourceCreateAdapter,
  withResourceCreateGuard,
  type ResourceCreateSaveAdapter,
  type ResourceEditSaveAdapter,
} from '../resource-save';

const createAdapter = (): ResourceCreateSaveAdapter => ({
  publishEntityType: 'prompt',
  isVersioned: false,
  createIn: vi.fn().mockResolvedValue({ id: 'prompts/bucket/a/new' }),
  saveIntoOrgUnit: vi.fn(),
});

describe('withResourceCreateGuard', () => {
  it('creates through the wrapped step while no message is returned', async () => {
    const adapter = createAdapter();
    const guarded = withResourceCreateGuard(adapter, () => undefined);

    if (!isResourceCreateAdapter(guarded)) throw new Error('not a create');
    await expect(guarded.createIn(['a'])).resolves.toEqual({
      id: 'prompts/bucket/a/new',
    });
    expect(adapter.createIn).toHaveBeenCalledWith(['a']);
  });

  it('rejects with the returned message and never creates once creating is blocked', async () => {
    const adapter = createAdapter();
    const guarded = withResourceCreateGuard(adapter, () => 'Not allowed');

    if (!isResourceCreateAdapter(guarded)) throw new Error('not a create');
    const result = guarded.createIn([]);
    await expect(result).rejects.toBeInstanceOf(ResourceSaveError);
    await expect(result).rejects.toThrow('Not allowed');
    expect(adapter.createIn).not.toHaveBeenCalled();
  });

  it('reads the message on every create rather than when wrapping', async () => {
    const adapter = createAdapter();
    const getMessage = vi.fn<() => string | undefined>(() => undefined);
    const guarded = withResourceCreateGuard(adapter, getMessage);
    expect(getMessage).not.toHaveBeenCalled();
    getMessage.mockReturnValue('Revoked');

    if (!isResourceCreateAdapter(guarded)) throw new Error('not a create');
    await expect(guarded.createIn([])).rejects.toThrow('Revoked');
    expect(adapter.createIn).not.toHaveBeenCalled();
  });

  it('keeps the other adapter members', () => {
    const adapter = createAdapter();
    const guarded = withResourceCreateGuard(adapter, () => undefined);

    expect(guarded).toMatchObject({
      publishEntityType: 'prompt',
      isVersioned: false,
      saveIntoOrgUnit: adapter.saveIntoOrgUnit,
    });
  });

  it('returns an edit adapter unchanged', () => {
    const adapter: ResourceEditSaveAdapter = {
      publishEntityType: 'prompt',
      isVersioned: false,
      saveInPlace: vi.fn(),
      move: vi.fn(),
    };
    const getMessage = vi.fn(() => 'Not allowed');

    expect(withResourceCreateGuard(adapter, getMessage)).toBe(adapter);
    expect(getMessage).not.toHaveBeenCalled();
  });
});
