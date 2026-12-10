import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { MetadataField } from '../../../models/metadata-field';
import { MetadataFormSkeleton } from '../MetadataFormSkeleton';

/*
 * The skeleton is decorative — hidden from assistive technology inside the
 * editor's shimmer — so there is no role or text to query. Its rows are the
 * direct children of its root, one per field row of `MetadataForm`.
 */
const countRows = (ui: ReactElement) => {
  const { container, unmount } = render(ui);
  // eslint-disable-next-line testing-library/no-node-access -- see above
  const rows = container.firstElementChild?.childElementCount ?? 0;
  unmount();
  return rows;
};

const FIELDS_WITHOUT_LOCALES = [
  MetadataField.Avatar,
  MetadataField.Name,
  MetadataField.Version,
  MetadataField.Description,
  MetadataField.Tags,
];

describe('MetadataFormSkeleton', () => {
  it('draws a Locales row by default', () => {
    expect(countRows(<MetadataFormSkeleton />)).toBe(
      countRows(<MetadataFormSkeleton fields={FIELDS_WITHOUT_LOCALES} />) + 1,
    );
  });

  it('drops only the Locales row when the host offers no locales', () => {
    expect(countRows(<MetadataFormSkeleton hasLocales={false} />)).toBe(
      countRows(<MetadataFormSkeleton fields={FIELDS_WITHOUT_LOCALES} />),
    );
  });

  it('draws no Locales row for a field list without it, whatever hasLocales says', () => {
    expect(
      countRows(
        <MetadataFormSkeleton fields={FIELDS_WITHOUT_LOCALES} hasLocales />,
      ),
    ).toBe(countRows(<MetadataFormSkeleton fields={FIELDS_WITHOUT_LOCALES} />));
  });
});
