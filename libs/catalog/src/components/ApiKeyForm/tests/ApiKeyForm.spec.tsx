import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiKeyForm } from '../ApiKeyForm';

describe('ApiKeyForm', () => {
  it('submits through onSubmit on Enter without a page reload', async () => {
    const onSubmit = vi.fn();
    render(
      <ApiKeyForm onSubmit={onSubmit}>
        <input aria-label="API key" type="password" />
      </ApiKeyForm>,
    );

    await userEvent.type(screen.getByLabelText('API key'), 'secret{Enter}');

    expect(onSubmit).toHaveBeenCalledOnce();
  });
});
