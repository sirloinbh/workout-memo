import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { Settings } from './settings';
import { json, mockApi } from './test/api';

// #589: an app that is not dark only gets a theme row that mirrors the header menu.
vi.mock('./lib/theme-config', () => ({ DARK_ONLY: false }));

test('the appearance group has a theme switcher that applies and saves the choice', async () => {
  localStorage.clear();
  mockApi(() => json({ enabled: false }));
  render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>,
  );
  const group = within(screen.getByRole('region', { name: 'Appearance' }));
  const user = userEvent.setup();
  await user.click(group.getByRole('radio', { name: 'Light' }));
  expect(localStorage.getItem('theme')).toBe('light');
  expect(document.documentElement).toHaveClass('light');
  document.documentElement.classList.remove('light');
});
