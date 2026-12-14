import { describe, expect, it, vi } from 'vitest';
import { bindDescriptionGeneration } from '../text-refinement';

describe('bindDescriptionGeneration', () => {
  it('sends the given inputs and the signal to the callback', async () => {
    const callback = vi.fn().mockResolvedValue('Generated');
    const inputs = { name: 'Travel Helper', topics: ['travel'] };
    const signal = new AbortController().signal;

    const { onGenerate } = bindDescriptionGeneration(callback, inputs);

    await expect(onGenerate?.(signal)).resolves.toBe('Generated');
    expect(callback).toHaveBeenCalledWith(inputs, signal);
  });

  it('turns generation off without a callback', () => {
    expect(
      bindDescriptionGeneration(undefined, { name: 'Name', topics: [] })
        .onGenerate,
    ).toBeUndefined();
  });

  it.each([
    ['Name', true],
    ['  ', false],
    ['', false],
  ])('allows generating for the Name %j: %s', (name, expected) => {
    expect(
      bindDescriptionGeneration(vi.fn(), { name, topics: [] }).canGenerate,
    ).toBe(expected);
  });
});
