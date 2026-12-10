import { Tabs } from '@epam/ai-dial-ui-kit';
import { FC } from 'react';

/* Id of the lone tab in the invisible row that holds the tab-row height on the first load. */
const TAB_ROW_PLACEHOLDER_ID = 'placeholder';
/* A non-breaking space gives that tab a full line box, so the row matches a real tab row's height. */
const TAB_ROW_PLACEHOLDER_LABEL = String.fromCharCode(0xa0);
const ignoreTabChange = () => undefined;

/** Invisible, inert single-tab row that holds the height of the catalog's tab row while its tabs are unknown. */
export const TabRowPlaceholder: FC = () => (
  <div aria-hidden inert className="invisible mx-4 shrink-0 desktop:mx-8">
    <Tabs
      tabs={[
        {
          id: TAB_ROW_PLACEHOLDER_ID,
          label: TAB_ROW_PLACEHOLDER_LABEL,
        },
      ]}
      activeTabId={TAB_ROW_PLACEHOLDER_ID}
      onTabChange={ignoreTabChange}
    />
  </div>
);
