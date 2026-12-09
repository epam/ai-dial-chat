import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** Asynchronous rewriting callback supplied by the consuming host. */
export type TextRefinementCallback = (
  value: string,
  signal: AbortSignal,
) => Promise<string>;

/** Asynchronous callback that writes text for an empty field, supplied by the consuming host. */
export type TextGenerationCallback = (signal: AbortSignal) => Promise<string>;

/** Field-local refinement feedback state. */
export enum TextRefinementState {
  Idle = 'idle',
  Pending = 'pending',
  Success = 'success',
  Error = 'error',
  Restored = 'restored',
  Unchanged = 'unchanged',
}

/** Controlled value and lifecycle inputs for one refinable field. */
export interface UseTextRefinementOptions {
  /** Current controlled field value. */
  value: string;
  /** Host rewriting callback. Omission disables refinement and clears its state. */
  onRefine?: TextRefinementCallback;
  /** Publishes a successful result or the original Undo baseline. */
  onChange: (value: string) => void;
  /** Disables refinement and cancels active work when true. Defaults to false. */
  disabled?: boolean;
  /** Draft identity; changing it resets state even when text is equal. */
  resetKey?: unknown;
  /**
   * Host callback that writes text for an empty field. When set, an empty or
   * whitespace-only field is in generate mode and its action calls this
   * instead of `onRefine`. Omission keeps the field refine-only.
   */
  onGenerate?: TextGenerationCallback;
  /**
   * Whether generating is possible right now, for example `false` while the
   * Name it is generated from is blank. Affects generate mode only. Defaults to true.
   */
  canGenerate?: boolean;
}

/** Controls and feedback for a single field. */
export interface TextRefinementResult {
  /** Current field-local feedback state. */
  state: TextRefinementState;
  /** Whether this field has a request in progress. */
  isPending: boolean;
  /** Whether the action can run: refining a nonblank value, or generating in generate mode while `canGenerate` holds. */
  canRefine: boolean;
  /** Whether the current mode has a callback to run: `onGenerate` in generate mode, `onRefine` otherwise. Absent means true. */
  hasAction?: boolean;
  /**
   * Whether the field is in generate mode: `onGenerate` is set and the Undo
   * baseline, or the value when there is none, is empty. Absent means false
   * (refine mode).
   */
  isGenerateMode?: boolean;
  /** Whether the latest request started in generate mode; selects the generate or refine copy for its feedback. Absent means false (refine mode). */
  isGenerateRequest?: boolean;
  /** Whether an original baseline can be restored. */
  canUndo: boolean;
  /** Refines the latest committed value, or the Undo baseline when one exists; duplicate activation is ignored. */
  refine: () => Promise<void>;
  /** Restores the baseline from before the first successful refinement. */
  undo: () => void;
  /** Cancels work and clears feedback and Undo without modifying the value. */
  reset: () => void;
}

/** Preserves an author's draft and Undo baseline across asynchronous controlled updates. */
export const useTextRefinement = (
  options: UseTextRefinementOptions,
): TextRefinementResult => {
  const [state, setState] = useState(TextRefinementState.Idle);
  const [canUndo, setCanUndo] = useState(false);
  const [baselineBlank, setBaselineBlank] = useState(false);
  const [isGenerateRequest, setIsGenerateRequest] = useState(false);
  const latest = useRef(options);
  const mounted = useRef(false);
  const lifecycle = useRef({
    value: options.value,
    resetKey: options.resetKey,
    generation: 0,
    controller: undefined as AbortController | undefined,
    baseline: undefined as string | undefined,
    expected: undefined as string | undefined,
  });

  const invalidate = useCallback(() => {
    const current = lifecycle.current;
    current.generation++;
    current.controller?.abort();
    current.controller = undefined;
    current.baseline = undefined;
    current.expected = undefined;
  }, []);

  const reset = useCallback(() => {
    invalidate();
    if (mounted.current) {
      setState(TextRefinementState.Idle);
      setCanUndo(false);
      setBaselineBlank(false);
      setIsGenerateRequest(false);
    }
  }, [invalidate]);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      invalidate();
    };
  }, [invalidate]);

  useLayoutEffect(() => {
    const previous = latest.current;
    const current = lifecycle.current;
    latest.current = options;
    const changed = current.value !== options.value;
    const acknowledged = changed && current.expected === options.value;
    if (
      current.resetKey !== options.resetKey ||
      (previous.onRefine && !options.onRefine) ||
      (previous.onGenerate && !options.onGenerate) ||
      (!previous.disabled && options.disabled) ||
      (changed && !acknowledged)
    ) {
      reset();
    } else if (acknowledged) {
      current.expected = undefined;
    }
    current.value = options.value;
    current.resetKey = options.resetKey;
  });

  const refine = useCallback(async () => {
    const input = latest.current;
    const current = lifecycle.current;
    const original = input.value;
    // After a result, regenerating rewrites the author's draft, not the previous result.
    const source = current.baseline ?? original;
    const { onGenerate, onRefine } = input;
    const isGenerate = Boolean(onGenerate) && !source.trim();
    if (
      !mounted.current ||
      input.disabled ||
      current.controller ||
      current.expected !== undefined
    )
      return;
    if (isGenerate ? input.canGenerate === false : !onRefine || !source.trim())
      return;
    const controller = new AbortController();
    current.controller = controller;
    const generation = ++current.generation;
    const isCurrent = () =>
      mounted.current &&
      generation === current.generation &&
      !controller.signal.aborted &&
      latest.current.value === original;
    setIsGenerateRequest(isGenerate);
    setState(TextRefinementState.Pending);
    try {
      const text = isGenerate
        ? await onGenerate?.(controller.signal)
        : await onRefine?.(source, controller.signal);
      if (!isCurrent()) return;
      if (typeof text !== 'string' || !text.trim())
        throw new Error('Empty refinement');
      if (text === original) {
        setState(TextRefinementState.Unchanged);
        return;
      }
      current.baseline ??= original;
      current.expected = text;
      setCanUndo(true);
      setBaselineBlank(!current.baseline.trim());
      setState(TextRefinementState.Success);
      latest.current.onChange(text);
    } catch (error) {
      if (!isCurrent()) return;
      if (
        typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        error.name === 'AbortError'
      ) {
        setState(TextRefinementState.Idle);
      } else {
        setState(TextRefinementState.Error);
      }
    } finally {
      if (generation === current.generation) current.controller = undefined;
    }
  }, []);

  const undo = useCallback(() => {
    const current = lifecycle.current;
    if (
      !mounted.current ||
      latest.current.disabled ||
      current.controller ||
      current.baseline === undefined
    )
      return;
    const original = current.baseline;
    current.baseline = undefined;
    current.expected = original;
    setCanUndo(false);
    setBaselineBlank(false);
    setState(TextRefinementState.Restored);
    latest.current.onChange(original);
  }, []);

  const isGenerateMode = Boolean(
    options.onGenerate && (canUndo ? baselineBlank : !options.value.trim()),
  );
  const canRunAction = isGenerateMode
    ? options.canGenerate !== false
    : Boolean(options.onRefine && options.value.trim());
  return {
    state,
    isPending: state === TextRefinementState.Pending,
    canRefine:
      canRunAction &&
      !options.disabled &&
      state !== TextRefinementState.Pending,
    hasAction: isGenerateMode || Boolean(options.onRefine),
    isGenerateMode,
    isGenerateRequest,
    canUndo,
    refine,
    undo,
    reset,
  };
};
