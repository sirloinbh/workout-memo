import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { App } from './app';
import * as push from './push';
import { fixClock, json, mockApi } from './test/api';
import { openPage } from './test/nav';

// #508, #589: one page of grouped rows for every preference.
vi.mock('./push', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./push')>()),
  loadPushStatus: vi.fn(),
}));
const loadPushStatus = vi.mocked(push.loadPushStatus);

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, '', '/settings');
  loadPushStatus.mockResolvedValue({ status: 'unsupported', publicKey: null });
});

function mount() {
  fixClock();
  return mockApi(({ url, method, body }) =>
    url.pathname.endsWith('/weekly-summary')
      ? json({ enabled: method === 'PUT' ? (body as { enabled: boolean }).enabled : false })
      : [],
  );
}

test('the page shows the data group as rows with links', async () => {
  mount();
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  const main = within(screen.getByRole('main'));
  expect(main.queryByText(/^rest\b/i)).toBeNull();
  expect(main.queryByLabelText(/when rest ends/i)).toBeNull();
  const data = within(main.getByRole('region', { name: 'Data' }));
  expect(data.getAllByRole('listitem')).toHaveLength(2);
  expect(data.getByRole('link', { name: 'Open Backup & Export' })).toHaveAttribute(
    'href',
    '/backup',
  );
  expect(data.getByRole('link', { name: 'Open Machine Library' })).toHaveAttribute(
    'href',
    '/machines',
  );
});

test('the notifications group appears where push works, and its switch is reachable by keyboard', async () => {
  loadPushStatus.mockResolvedValue({ status: 'on', publicKey: 'key' });
  const mock = mount();
  render(<App />);
  const user = userEvent.setup();
  const group = within(await screen.findByRole('region', { name: 'Notifications' }));
  const toggle = group.getByRole('switch', { name: /weekly summary/i });
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  toggle.focus();
  await user.keyboard(' ');
  await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
  expect(mock.requests.at(-1)).toMatchObject({ method: 'PUT', body: { enabled: true } });
});

test('this app is dark only, so there is no appearance group', async () => {
  mount();
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Settings' });
  expect(screen.queryByRole('region', { name: 'Appearance' })).toBeNull();
});

test('the dashboard no longer holds the weekly summary switch', async () => {
  mount();
  render(<App />);
  const user = userEvent.setup();
  await openPage('Dashboard', user);
  await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
  expect(screen.queryByRole('switch', { name: /weekly summary/i })).toBeNull();
});
