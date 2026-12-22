/** Default upper bound of a project's Instructions, in Unicode code points. */
export const PROJECT_INSTRUCTIONS_MAX_LENGTH = 32000;

/** Returns whether `instructions` exceeds the supplied Unicode code point limit. */
export const isProjectInstructionsTooLong = (
  instructions: string,
  maxLength: number = PROJECT_INSTRUCTIONS_MAX_LENGTH,
): boolean => {
  /* UTF-16 length is at least the code point count, so a short string needs no iteration. */
  if (instructions.length <= maxLength) return false;
  let count = 0;
  for (const _ of instructions) {
    count += 1;
    if (count > maxLength) return true;
  }
  return false;
};
