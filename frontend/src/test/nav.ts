import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

type User = ReturnType<typeof userEvent.setup>;

// Pages are links in the main menu (#62); the current one is aria-current="page".
// #583: the shell renders a bottom tab bar, a rail and a sidebar, so the full sidebar (the last "Main menu") is used.
export const fullMenu = () =>
  screen
    .getAllByRole('navigation', { name: 'Main menu' })
    .reduce((a, b) =>
      within(b).queryAllByRole('link').length > within(a).queryAllByRole('link').length ? b : a,
    );

export async function openPage(label: string, user: User = userEvent.setup()) {
  const menu = fullMenu();
  await user.click(within(menu).getByRole('link', { name: label }));
  await waitFor(() =>
    expect(within(menu).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page'),
  );
}

// #508: Backup & Export and the Machine Library are reached from Settings, not the main menu.
export async function openFromSettings(label: string, user: User = userEvent.setup()) {
  await openPage('Settings', user);
  await user.click(await screen.findByRole('link', { name: `Open ${label}` }));
  await waitFor(() =>
    expect(window.location.pathname).toBe(label === 'Backup & Export' ? '/backup' : '/machines'),
  );
}
