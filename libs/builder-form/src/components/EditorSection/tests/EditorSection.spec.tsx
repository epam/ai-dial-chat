import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BUILDER_FORM_CLASS } from '../../../constants/public-class-names';
import { EditorSection } from '../EditorSection';

/*
 * The section carries no role when untitled, so the public-class cases locate
 * content by text and walk up to the stamped element; querying *by* the class
 * would still pass with the class on the wrong node.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`.${className}`);

describe('EditorSection', () => {
  it('names the section after its title', () => {
    render(
      <EditorSection title="Setup">
        <p>Body</p>
      </EditorSection>,
    );
    expect(screen.getByRole('region', { name: 'Setup' })).toBeTruthy();
  });

  it('leaves an untitled section unnamed', () => {
    render(
      <EditorSection>
        <p>Body</p>
      </EditorSection>,
    );
    expect(screen.queryByRole('region')).toBeNull();
  });

  /*
   * The public class names are this package's styling contract. A lost class
   * fails silently — the build passes and a host's stylesheet simply stops
   * applying — so they are asserted here rather than left to review.
   */
  describe('public class names', () => {
    it('stamps every editor section, titled or not', () => {
      render(
        <>
          <EditorSection title="Metadata">
            <p>Named body</p>
          </EditorSection>
          <EditorSection>
            <p>Untitled body</p>
          </EditorSection>
        </>,
      );

      for (const text of ['Named body', 'Untitled body']) {
        expect(
          closestWithClass(screen.getByText(text), BUILDER_FORM_CLASS.section),
        ).toBeTruthy();
      }
    });

    it('keeps a caller className alongside the section class', () => {
      render(
        <EditorSection className="host-section">
          <p>Body</p>
        </EditorSection>,
      );

      const section = closestWithClass(
        screen.getByText('Body'),
        BUILDER_FORM_CLASS.section,
      );
      expect(section!.classList).toContain('host-section');
    });
  });
});
