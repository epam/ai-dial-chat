import type { TextRefinementLabels } from '@epam/ai-dial-chat-shared';
import type { EditorThemes } from '@epam/ai-dial-ui-kit';
import type { ReactNode } from 'react';
import type { ScheduledTaskRepeat } from '../types/scheduled-task-schedule';
import type { ScheduledTaskCreateFormBudget } from './scheduled-task-budget-props';
import type {
  ScheduledTaskTimezoneClassNames,
  ScheduledTaskTimezoneColors,
  ScheduledTaskTimezoneLabels,
  ScheduledTaskTimezoneOption,
} from './scheduled-task-timezone-props';

/** A single option rendered in the Repeat dropdown. */
export interface ScheduledTaskRepeatOption {
  /** Stable identifier for this option, passed back via `onFieldChange('repeat', key)`. */
  key: ScheduledTaskRepeat;
  /** Localized display label for this repeat option. */
  label: string;
}

/** One weekday segment in the Custom repeat's day-of-week control. */
export interface ScheduledTaskCustomDayOption {
  /** Segment value: the APScheduler-convention day string `'0'` (Monday) – `'6'` (Sunday). */
  value: string;
  /** Single-character visible label, e.g. "M". */
  shortLabel: string;
  /** Full day name used as the segment's accessible name, e.g. "Monday". */
  fullName: string;
}

/** Current form field values for the {@link ScheduledTaskCreateForm} component. */
export interface ScheduledTaskCreateFormValues {
  /** The scheduled task's display name (required). */
  displayName: string;
  /** How often the task repeats. */
  repeat: ScheduledTaskRepeat;
  /** IANA time zone the schedule is evaluated in, such as `Europe/Berlin`; `time`, `runAt` and the activity-window dates are wall time in it. */
  timezone: string;
  /** Local datetime-local input value used when `repeat` is `'oneTime'`. */
  runAt?: string;
  /** `HH:mm` time-of-day used when `repeat` is `'daily'`, `'weekly'`, `'monthly'`, or `'custom'`. */
  time: string;
  /** Day of week (`'0'`-`'6'`) used when `repeat` is `'weekly'`. */
  dayOfWeek?: string;
  /** Day of month (`'1'`-`'31'`) used when `repeat` is `'monthly'`. */
  dayOfMonth?: string;
  /** Minute of the hour (`'0'`-`'59'`) used when `repeat` is `'hourly'`. */
  minute?: string;
  /** Days of week (`'0'` Monday – `'6'` Sunday, sorted Monday first) used when `repeat` is `'custom'`. */
  daysOfWeek?: string[];
  /** Window-start boundary: a whole local day as `YYYY-MM-DD`. Ignored when `repeat` is `'oneTime'`. */
  startDate?: string;
  /** Window-end boundary: a whole local day as `YYYY-MM-DD`. Ignored when `repeat` is `'oneTime'`. */
  endDate?: string;
  /** Selected deployment id sent to the BFF as `model` (required). */
  modelId: string;
  /** Optional human-readable summary sent to the BFF as `description` (max 500 characters). */
  description?: string;
  /** Prompt text; may be empty when a skill is selected. */
  prompt: string;
  /** Optional selected skill references, independent of its display metadata. */
  skillUrls?: string[];
  /** Budget the task runs on: a budget id, or `null`/`undefined` for Default. Read only while the host passes the `budget` group. */
  budget?: string | null;
}

/** Validation error messages keyed by {@link ScheduledTaskCreateFormValues} field. */
export interface ScheduledTaskCreateFormErrors {
  /** Error shown under the display name field. */
  displayName?: string;
  /** Error shown under the time zone field. */
  timezone?: string;
  /** Error shown under the run-at field. */
  runAt?: string;
  /** Error shown under the time field. */
  time?: string;
  /** Error shown under the day-of-week field. */
  dayOfWeek?: string;
  /** Error shown under the Custom days-of-week button row. */
  daysOfWeek?: string;
  /** Error shown under the day-of-month field. */
  dayOfMonth?: string;
  /** Error shown under the minute field. */
  minute?: string;
  /** Error shown under the start-date field. */
  startDate?: string;
  /** Error shown under the end-date field. */
  endDate?: string;
  /** Error shown under the model field. */
  modelId?: string;
  /** Error shown under the description field. */
  description?: string;
  /** Error shown under the prompt field. */
  prompt?: string;
  /** Error shown under the skill field, or at form level when the slot is hidden. */
  skillUrls?: string;
  /** Error shown under the budget field. */
  budget?: string;
}

/** Localized labels used by the {@link ScheduledTaskCreateForm} component. */
export interface ScheduledTaskCreateFormLabels extends TextRefinementLabels {
  /** Page/header title, e.g. "New task". */
  pageTitle: string;
  /** Accessible label for the header's back control. */
  backButtonLabel: string;
  /** Section heading for the Details column. */
  detailsSectionTitle: string;
  /** Section subtitle for the Details column. */
  detailsSectionSubtitle: string;
  /** Section heading for the Configuration column. */
  configurationSectionTitle: string;
  /** Display name field label. */
  displayNameLabel: string;
  /** Display name required-field validation message. */
  displayNameRequired: string;
  /** Run-at field label (shown when `repeat` is "oneTime"). */
  runAtLabel: string;
  /** Placeholder shown in the run-at picker when unset. */
  runAtPlaceholder: string;
  /** Time-of-day field label (shown when `repeat` is "daily", "weekly", "monthly", or "custom"). */
  timeLabel: string;
  /** Validation message shown under the time field when its visible draft is not a complete `HH:mm` value. */
  timeInvalidLabel: string;
  /** Accessible label for the Repeat dropdown. */
  repeatLabel: string;
  /** Options rendered in the Repeat dropdown. */
  repeatOptions: ScheduledTaskRepeatOption[];
  /** Day-of-week field label (shown when `repeat` is "weekly"). */
  dayOfWeekLabel: string;
  /** Day-of-month field label (shown when `repeat` is "monthly"). */
  dayOfMonthLabel: string;
  /** Minute field label (shown when `repeat` is "hourly"). */
  minuteLabel: string;
  /** Label of the Custom repeat's days-of-week button row, e.g. "Days". */
  daysOfWeekLabel: string;
  /** Weekday buttons of the Custom repeat's days-of-week row, Monday-first. */
  customDayOptions: ScheduledTaskCustomDayOption[];
  /** Start-date field label (shown when `repeat` is not "oneTime"; the field itself is optional, so this label carries no required marker). */
  startDateLabel: string;
  /** Placeholder shown in the start-date picker when unset. */
  startDatePlaceholder: string;
  /** End-date field label (shown when `repeat` is not "oneTime"; the field itself is optional, so this label carries no required marker). */
  endDateLabel: string;
  /** Placeholder shown in the end-date picker when unset. */
  endDatePlaceholder: string;
  /** Label for the Model or Agent field, rendered above `modelSelector`. */
  modelOrAgentLabel: string;
  /** Description textarea label. */
  descriptionLabel: string;
  /** Accessible label for the Instructions markdown editor. */
  instructionsLabel: string;
  /** Optional label above the host-composed skill selector. */
  skillLabel?: string;
  /** Optional placeholder forwarded to the Instructions editor. */
  instructionsPlaceholder?: string;
  /** Accessible label of the spinner shown while the Instructions editor loads. Defaults to `'Loading editor'`. */
  editorLoadingAriaLabel?: string;
  /** Label for the Cancel action. */
  cancelButtonLabel: string;
  /** Label for the Save action (submits the create form). */
  createButtonLabel: string;
  /** Accessible name for the Save action's busy indicator, announced while `isSubmitting` is `true`. Defaults to `'Saving'`. */
  submittingLabel?: string;
  /** Title of the discard confirmation. Defaults to `'Discard unsaved changes?'`. */
  discardTitle?: string;
  /** Body of the discard confirmation. Defaults to `'You have unsaved changes. Leaving now will discard them.'`. */
  discardMessage?: string;
  /** Label of the discard confirmation's confirming action below the desktop breakpoint. Defaults to `'Discard'`. */
  discardConfirmMobileLabel?: string;
  /** Label of the discard confirmation's confirming action. Defaults to `'Discard changes'`. */
  discardConfirmLabel?: string;
  /** Label of the discard confirmation's cancel action. Defaults to `'Keep editing'`. */
  discardCancelLabel?: string;
}

/**
 * Color overrides for the {@link ScheduledTaskCreateForm} component, applied
 * as CSS custom properties with app theme fallbacks.
 */
export interface ScheduledTaskCreateFormColors {
  /** Refinement status text color. Defaults to the kit `CaptionText` color (`--text-secondary`). */
  refineActionText?: string;
  /** Refinement error color. Defaults to --text-error. */
  refineErrorText?: string;
  /** Root container background. Fallback: `--bg-layer-base`. */
  background?: string;
  /** Header row's bottom border color. Fallback: `--stroke-tertiary`. */
  headerBorder?: string;
  /** Details column's end-edge divider color. Fallback: `--stroke-tertiary`. */
  detailsColumnBorder?: string;
  /** Section subtitle text color. Fallback: `--text-secondary`. */
  sectionSubtitleText?: string;
  /** Instructions editor's validation error text color. Fallback: `--text-error`. */
  instructionsErrorText?: string;
}

/** Typography overrides for the {@link ScheduledTaskCreateForm} component. */
export interface ScheduledTaskCreateFormTypography {
  /** Refinement feedback typography. Defaults to the kit `CaptionText` class (`'dial-tiny-text'`). */
  refineFeedbackClassName?: string;
  /** CSS class applied to the title. Defaults to `'dial-h1-text'`. */
  titleClassName?: string;
  /** CSS class applied to a section heading. Defaults to `'dial-body-semi-text'`. */
  sectionTitleClassName?: string;
  /** CSS class applied to a section subtitle. Defaults to `'dial-tiny-text'`. */
  sectionSubtitleClassName?: string;
  /** CSS class applied to the Instructions label. Defaults to `'dial-body-semi-text mb-1'`. */
  instructionsLabelClassName?: string;
  /** CSS class applied to the form's field validation errors. Defaults to `'dial-tiny-text'`. */
  instructionsErrorClassName?: string;
}

/** Style overrides for the {@link ScheduledTaskCreateForm} component. */
export interface ScheduledTaskCreateFormStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: ScheduledTaskCreateFormColors;
  /** Typography class overrides. */
  typography?: ScheduledTaskCreateFormTypography;
  /** Layout values scoped to this form instance. */
  layout?: { detailsWidth?: string; columnGap?: string };
}

/** What the host supplies so the form can offer a time zone picker. */
export interface ScheduledTaskCreateFormTimezone {
  /** Selectable zones, already sorted. */
  options: ScheduledTaskTimezoneOption[];
  /** The viewer's own zone, listed first. */
  browserTimezoneId?: string;
  /** Localized picker and hint strings. */
  labels?: ScheduledTaskTimezoneLabels;
  /** Picker color overrides. */
  colors?: ScheduledTaskTimezoneColors;
  /** Picker typography overrides. */
  classNames?: ScheduledTaskTimezoneClassNames;
}

/** Props for the {@link ScheduledTaskCreateForm} component. */
export interface ScheduledTaskCreateFormProps {
  /** Optional Description rewrite callback; omission hides its action. */
  onRefineDescription?: (value: string, signal: AbortSignal) => Promise<string>;
  /** Optional Instructions rewrite callback; omission hides its action. */
  onRefineInstructions?: (
    value: string,
    signal: AbortSignal,
  ) => Promise<string>;
  /** Localized labels. */
  labels: ScheduledTaskCreateFormLabels;
  /** Time zone picker data; omit it to hide the picker and leave the zone to the host. */
  timezone?: ScheduledTaskCreateFormTimezone;
  /** Budget field data; omit it to hide the field and leave the budget to the host. */
  budget?: ScheduledTaskCreateFormBudget;
  /** Current field values. */
  values: ScheduledTaskCreateFormValues;
  /**
   * Values the form was opened with. When set, Back and Cancel ask for
   * confirmation while `values` differs from it (see
   * `hasScheduledTaskFormChanges`), and the browser warns before the page
   * unloads. Omit it to leave unsaved-change handling to the host.
   */
  initialValues?: ScheduledTaskCreateFormValues;
  /** Current per-field validation errors. */
  errors: ScheduledTaskCreateFormErrors;
  /**
   * Fully-composed deployment-selector control rendered in the Model or
   * Agent field, in place of a lib-owned control. Opaque to the lib — it is
   * rendered verbatim, wrapped by the lib's own required-label/error markup.
   */
  modelSelector: ReactNode;
  /**
   * Id applied to the Model or Agent field's `Label` element. The host
   * generates this (e.g. via React `useId()`) and must pass the same value
   * as `modelSelector`'s own `aria-labelledby` target, so the two stay
   * linked without a literal id that could collide across form instances.
   */
  modelLabelId: string;
  /** Optional host-composed skill control, rendered above Instructions. */
  skillSelector?: ReactNode;
  /** Called with the changed field key and its new value whenever any field is edited. */
  onFieldChange: <K extends keyof ScheduledTaskCreateFormValues>(
    field: K,
    value: ScheduledTaskCreateFormValues[K],
  ) => void;
  /** Called when the user activates the header's back control. */
  onBack: () => void;
  /** Called when the user activates the Cancel action. */
  onCancel: () => void;
  /** Called when the user activates the Save action. */
  onSubmit: () => void;
  /** When `true`, the Save action is disabled and shows a busy affordance. Defaults to `false`. */
  isSubmitting?: boolean;
  /** Disables Save while the host validates external selections. */
  isSubmitDisabled?: boolean;
  /** Color theme applied to the Instructions markdown editor. Defaults to the editor's own default (`EditorThemes.light`). */
  markdownEditorTheme?: EditorThemes;
  /** Optional replacement for the default back icon. */
  backIcon?: ReactNode;
  /** Additional class name on the form root. */
  className?: string;
  /** Style overrides. */
  styles?: ScheduledTaskCreateFormStyles;
}
