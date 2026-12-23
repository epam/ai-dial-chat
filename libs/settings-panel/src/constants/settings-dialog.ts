/*
 * Kit 0.16.1 draws the Select option list with `shadow-md` only, which fades
 * into a light settings panel, so the next field's border reads as sticking
 * out from under the open list. Drop this once the kit's overlay carries a
 * border of its own.
 */
/** `listClassName` hosts pass to kit `Select` inside `SettingsFieldGroup` so the open list keeps a visible edge. */
export const SETTINGS_SELECT_LIST_CLASS_NAME = 'border border-tertiary'; // lib-theming-ignore: kit Select list edge workaround, see above
