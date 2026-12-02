import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SettingsFieldGroup } from '../SettingsFieldGroup';

describe('SettingsFieldGroup', () => {
  it('renders a level-3 heading before its fields', () => {
    render(
      <SettingsFieldGroup title="General">
        <label>
          Theme
          <input />
        </label>
        <label>
          Language
          <input />
        </label>
      </SettingsFieldGroup>,
    );

    const heading = screen.getByRole('heading', { level: 3, name: 'General' });
    const [theme, language] = screen.getAllByRole('textbox');
    expect(
      heading.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      heading.compareDocumentPosition(language) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('applies the host heading class instead of the default', () => {
    render(
      <SettingsFieldGroup title="General" titleClassName="dial-body-semi-text">
        <span />
      </SettingsFieldGroup>,
    );

    const heading = screen.getByRole('heading', { name: 'General' });
    expect(heading.className).toContain('dial-body-semi-text');
    expect(heading.className).not.toContain('dial-small-semi-text');
  });
});
