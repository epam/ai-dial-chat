import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DeploymentSize } from '../../../types/deployment-icon-size';
import { AppIdentity } from '../AppIdentity';

/* The name box is the clamped wrapper around the kit `Highlight` that holds the text. */
const getNameBox = () =>
  // eslint-disable-next-line testing-library/no-node-access -- the name box has no role or name of its own; it is the text's direct parent.
  screen.getByText('Long prompt name').parentElement as HTMLElement;

describe('AppIdentity — name lines', () => {
  it.each([DeploymentSize.SM, DeploymentSize.LG])(
    'wraps the name onto two lines by default at size %s',
    (size) => {
      render(<AppIdentity name="Long prompt name" size={size} />);

      expect(getNameBox().className).toContain('line-clamp-2');
    },
  );

  it('keeps the name on one line when the caller asks for it', () => {
    render(
      <AppIdentity
        name="Long prompt name"
        size={DeploymentSize.LG}
        isNameOneLine
      />,
    );

    expect(getNameBox().className).not.toContain('line-clamp-2');
  });
});
