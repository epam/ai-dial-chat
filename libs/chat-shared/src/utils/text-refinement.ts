import type { UseTextRefinementOptions } from '../hooks/useTextRefinement';
import type {
  DescriptionGenerationCallback,
  DescriptionGenerationInputs,
} from '../models/text-refinement';

/**
 * Returns the `onGenerate` and `canGenerate` options of `useTextRefinement`
 * for a Description generated from an editor's current metadata: generation
 * sends `inputs`, and it is possible only while the Name is not blank.
 * @param callback - host Description generation; `undefined` turns generation off
 * @param inputs - the editor's current Name and tags
 */
export const bindDescriptionGeneration = (
  callback: DescriptionGenerationCallback | undefined,
  inputs: DescriptionGenerationInputs,
): Pick<UseTextRefinementOptions, 'onGenerate' | 'canGenerate'> => ({
  onGenerate: callback ? (signal) => callback(inputs, signal) : undefined,
  canGenerate: Boolean(inputs.name.trim()),
});
