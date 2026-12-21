/* Minimum pixel width the main content area must retain when a side panel is open. */
export const MIN_CONTENT_AREA_WIDTH = 400;

/* Desktop navigation sidebar width in pixels; mirrors `NavigationSidebar`'s `w-[72px]` / `w-[336px]` column classes. */
export const NAVIGATION_SIDEBAR_COLLAPSED_WIDTH = 72;
export const NAVIGATION_SIDEBAR_EXPANDED_WIDTH = 336;

/* Conversation sources panel width in pixels: its minimum and its width before the user resizes it. */
export const SOURCES_PANEL_MIN_WIDTH = 312;
export const SOURCES_PANEL_DEFAULT_WIDTH = 360;

/* Narrowest the attachment canvas may be on a conversation, in pixels. */
export const CONVERSATION_CANVAS_MIN_WIDTH = 600;

/* Preview panel on the file manager page: share of the viewport, and its bounds in pixels. */
export const FILE_MANAGER_CANVAS_WIDTH_RATIO = 0.33;
export const FILE_MANAGER_CANVAS_MIN_WIDTH = 400;
export const FILE_MANAGER_CANVAS_DEFAULT_MAX_WIDTH = 640;

/**
 * Height and vertical padding shared by the page headers (Catalog, File
 * manager, Usage, Scheduled tasks) in both navigation layouts: 16px above and
 * below a title row that is at least 40px tall, so a 40px action button beside
 * the title does not change the header's height.
 */
export const PAGE_HEADER_ROW_CLASS = 'min-h-[72px] py-4';

/**
 * The message column of `ConversationView` and of its loading skeleton
 * (`ConversationViewSkeleton`): one width, padding and gap, so the skeleton's
 * bubbles sit where the messages appear.
 */
export const CONVERSATION_MESSAGE_COLUMN_CLASS =
  'mx-auto flex w-full max-w-[760px] min-w-0 shrink-0 flex-col gap-[26px] px-6 pt-7';

/** `id` of the mobile sidebar drawer, referenced by the header toggle's `aria-controls`. */
export const MOBILE_SIDEBAR_ID = 'mobile-sidebar';
