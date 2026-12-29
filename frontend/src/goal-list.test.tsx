import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { App } from './app';
import { fixClock, json, mockApi } from './test/api';
import { cancelDelete, confirmDelete } from './test/confirm';
import { openPage } from './test/nav';

// #102: the goal list on the common Card and Badge. Today is 2026-10-15 in Seoul.
const goal = (
  id: number,
  exercise: string,
  deadline: string,
  achieved: boolean,
  best_weight: number | null = null,
) => ({
  id,
  exercise,
  target_weight: 100,
  target_reps: 10,
  start_date: '2026-10-01',
  deadline,
  achieved,
  best_weight,
});

function mount(goals: ReturnType<typeof goal>[]) {
  fixClock();
  const api = mockApi(({ method, url }) => {
    if (url.pathname.startsWith('/api/goals/') && method === 'DELETE') {
      const id = Number(url.pathname.split('/').at(-1));
      goals = goals.filter((g) => g.id !== id);
      return { ok: true };
    }
    if (url.pathname === '/api/goals') return goals;
    return [];
  });
  return { user: userEvent.setup(), requests: api.requests };
}
const card = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest<HTMLElement>('[data-slot="card"]')!;

test('each goal card shows its state, target and period', async () => {
  const ui = mount([
    goal(1, 'Benchpress', '2026-12-31', false),
    goal(2, 'Leg Press', '2026-10-10', false),
    goal(3, 'Lat Pulldown', '2026-10-10', true),
  ]);
  render(<App />);
  await openPage('My Goals', ui.user);
  await screen.findByRole('heading', { level: 2, name: 'Benchpress' });

  const challenge = card('Benchpress');
  expect(within(challenge).getByText('In progress')).toHaveAttribute('data-slot', 'badge');
  expect(challenge.textContent).toMatch(/100 kg × 10 reps/);
  expect(challenge.textContent).toMatch(/2026-10-01 — 2026-12-31/);
  expect(within(card('Leg Press')).getByText('Period ended')).toBeInTheDocument();
  const done = card('Lat Pulldown');
  expect(within(done).getByText('Achieved')).toBeInTheDocument();
});

test('deleting a goal asks first and removes only that card', async () => {
  const ui = mount([
    goal(1, 'Benchpress', '2026-12-31', false),
    goal(2, 'Squat', '2026-12-31', false),
  ]);
  render(<App />);
  await openPage('My Goals', ui.user);
  await ui.user.click(await screen.findByRole('button', { name: 'Delete Benchpress goal' }));
  await confirmDelete(ui.user);
  await waitFor(() =>
    expect(screen.queryByRole('heading', { level: 2, name: 'Benchpress' })).toBeNull(),
  );
  expect(screen.getByRole('heading', { level: 2, name: 'Squat' })).toBeInTheDocument();
  expect(ui.requests.filter((r) => r.method === 'DELETE').map((r) => r.url.pathname)).toEqual([
    '/api/goals/1',
  ]);
});

// #757
test('a goal is edited in place, and Extend proposes four more weeks for an ended one', async () => {
  const ui = mount([
    goal(1, 'Benchpress', '2026-12-31', false),
    goal(2, 'Leg Press', '2026-10-10', false),
  ]);
  render(<App />);
  await openPage('My Goals', ui.user);
  await ui.user.click(await screen.findByRole('button', { name: 'Edit Benchpress goal' }));
  let dialog = within(screen.getByRole('dialog', { name: 'Edit goal' }));
  expect(dialog.getByLabelText('Exercise name')).toHaveValue('Benchpress');
  expect(dialog.getByLabelText('End date')).toHaveValue('2026-12-31');
  await ui.user.clear(dialog.getByLabelText('Goal total weight (kg)'));
  await ui.user.type(dialog.getByLabelText('Goal total weight (kg)'), '105');
  await ui.user.click(dialog.getByRole('button', { name: 'Save goal' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const puts = () => ui.requests.filter((r) => r.method === 'PUT');
  expect(puts()[0]?.path).toBe('/api/goals/1');
  expect(puts()[0]?.body).toEqual({
    exercise: 'Benchpress',
    target_weight: 105,
    target_reps: 10,
    start_date: '2026-10-01',
    deadline: '2026-12-31',
  });

  expect(screen.queryByRole('button', { name: 'Extend Benchpress goal' })).toBeNull();
  await ui.user.click(screen.getByRole('button', { name: 'Extend Leg Press goal' }));
  dialog = within(screen.getByRole('dialog', { name: 'Edit goal' }));
  expect(dialog.getByLabelText('End date')).toHaveValue('2026-11-11');
  await ui.user.click(dialog.getByRole('button', { name: 'Save goal' }));
  await waitFor(() => expect(puts()).toHaveLength(2));
  expect(puts()[1]?.path).toBe('/api/goals/2');
  expect(puts()[1]?.body).toMatchObject({ start_date: '2026-10-01', deadline: '2026-11-11' });
  expect(ui.requests.some((r) => r.method === 'POST')).toBe(false);
});

test('a cancelled delete sends nothing', async () => {
  const ui = mount([goal(1, 'Benchpress', '2026-12-31', false)]);
  render(<App />);
  await openPage('My Goals', ui.user);
  await ui.user.click(await screen.findByRole('button', { name: 'Delete Benchpress goal' }));
  await cancelDelete(ui.user);
  expect(ui.requests.some((r) => r.method === 'DELETE')).toBe(false);
  expect(screen.getByRole('heading', { level: 2, name: 'Benchpress' })).toBeInTheDocument();
});

test('without goals the empty state shows the title', async () => {
  const ui = mount([]);
  render(<App />);
  await openPage('My Goals', ui.user);
  await screen.findByRole('heading', {
    level: 2,
    name: 'Set a goal for your next workout',
  });
});

// #644: the best weight so far against the target, on the Goals page and the Dashboard.
test('a strength goal shows its best weight against the target as a bullet chart', async () => {
  const ui = mount([
    goal(1, 'Benchpress', '2026-12-31', false, 90),
    goal(2, 'Squat', '2026-12-31', false, null),
    goal(3, 'Leg Press', '2026-10-10', true, 120),
  ]);
  render(<App />);
  await openPage('My Goals', ui.user);
  await screen.findByRole('heading', { level: 2, name: 'Benchpress' });
  const bench = within(card('Benchpress')).getByRole('meter', { name: 'Best weight at 10+ reps' });
  expect(bench).toHaveAttribute('aria-valuenow', '90');
  expect(bench).toHaveAttribute('aria-valuetext', '90 / 100 kg');
  expect(
    within(card('Squat')).getByRole('meter', { name: 'Best weight at 10+ reps' }),
  ).toHaveAttribute('aria-valuetext', 'No qualifying set yet');
  expect(
    within(card('Leg Press')).getByRole('meter', { name: 'Best weight at 10+ reps' }),
  ).toHaveAttribute('aria-valuetext', '120 / 100 kg');
});

test('the dashboard lists only goals that are still open', async () => {
  fixClock();
  window.history.replaceState(null, '', '/dashboard');
  mockApi(({ url }) =>
    url.pathname === '/api/goals'
      ? [
          goal(1, 'Benchpress', '2026-12-31', false, 90),
          goal(2, 'Squat', '2026-10-10', false, 50),
          goal(3, 'Leg Press', '2026-12-31', true, 120),
        ]
      : [],
  );
  render(<App />);
  const section = await screen.findByRole('heading', { level: 2, name: 'Goal progress' });
  const list = section.closest<HTMLElement>('[data-slot="goal-progress"]')!;
  expect(within(list).getAllByRole('meter')).toHaveLength(1);
  expect(within(list).getByText('Benchpress')).toBeInTheDocument();
});

// #734: the page is behind the dialog, so a message there is not seen.
test('a failed goal save shows its message in the open dialog, and a new dialog starts clean', async () => {
  fixClock();
  const api = mockApi(({ method, url }) =>
    url.pathname === '/api/goals' && method === 'POST'
      ? json({ error: 'The goal could not be saved' }, 500)
      : [],
  );
  const user = userEvent.setup();
  render(<App />);
  await openPage('My Goals', user);
  await user.click(screen.getByRole('button', { name: 'Add goal' }));
  const dialog = screen.getByRole('dialog', { name: 'Progressive overload goals' });
  await user.type(within(dialog).getByLabelText('Exercise name'), 'Benchpress');
  await user.type(within(dialog).getByLabelText('Goal total weight (kg)'), '80');
  await user.click(within(dialog).getByRole('button', { name: 'Save goal' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('The goal could not be saved');
  expect(screen.getAllByText('The goal could not be saved')).toHaveLength(1);
  expect(within(dialog).getByRole('button', { name: 'Save goal' })).toBeEnabled();
  expect(api.requests.filter((r) => r.method === 'POST')).toHaveLength(1);

  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByText('The goal could not be saved')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Add goal' }));
  expect(within(screen.getByRole('dialog')).queryByRole('alert')).toBeNull();
});

test('a failed goal delete still shows its message on the page', async () => {
  fixClock();
  mockApi(({ method, url }) => {
    if (method === 'DELETE') return json({ error: 'The goal could not be deleted' }, 500);
    return url.pathname === '/api/goals' ? [goal(1, 'Benchpress', '2026-12-31', false)] : [];
  });
  const user = userEvent.setup();
  render(<App />);
  await openPage('My Goals', user);
  await user.click(await screen.findByRole('button', { name: 'Delete Benchpress goal' }));
  await confirmDelete(user);
  expect(await screen.findByText('The goal could not be deleted')).toBeInTheDocument();
});
