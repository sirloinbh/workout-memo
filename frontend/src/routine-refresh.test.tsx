import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { App } from './app';
import { toastWithUndo } from './components/toasts/toasts';
import type { Progress } from './progress-data';
import { fixClock, json, mockApi } from './test/api';
import { at } from './test/at';
import { openPage } from './test/nav';

// #584: a delete waits for its Undo toast; the test ends that wait by hand.
vi.mock('./components/toasts/toasts', () => ({ toastWithUndo: vi.fn() }));

// #732: today's routine follows writes and the date. The clock starts on Thursday 2026-10-15 in Seoul.
const first = '2026-10-15';
const next = '2026-10-16';
const plans: Record<string, string> = { [first]: 'Squat', [next]: 'Bench Press' };

function mount(path = '/') {
  fixClock();
  window.history.replaceState(null, '', path);
  const server = { today: first, cardioDone: 0, workouts: [workout], down: false };
  const progress = (): Progress => ({
    today: server.today,
    routine: { id: 7, name: '12-week routine' },
    start_date: first,
    status: 'active',
    cardio_summary: { done: server.cardioDone, planned: 1 },
    today_plan: {
      date: server.today,
      week: 1,
      rest: false,
      target: {
        order: 1,
        week: 1,
        is_deload: false,
        split_index: 0,
        split_name: 'Day',
        change: null,
        exercises: [
          {
            exercise: plans[server.today] ?? '',
            sets: server.workouts.length + 1,
            weight: 100,
            reps: 5,
            base: { sets: 1, weight: 100, reps: 5 },
          },
        ],
      },
    },
    this_week: [],
    weeks: [],
    previous: {},
  });
  const api = mockApi(({ method, url }) => {
    if (url.pathname === '/api/routine-progress') {
      if (server.down) throw new TypeError('Failed to fetch');
      return progress();
    }
    if (url.pathname === '/api/cardio-sessions/records')
      return { longest: [], best5k: null, best10k: null };
    if (url.pathname === '/api/cardio-sessions' && method === 'POST') {
      server.cardioDone = 1;
      return json({ id: 1 }, 201);
    }
    if (url.pathname === '/api/workouts/3' && method === 'DELETE') {
      server.workouts = [];
      return { ok: true };
    }
    if (url.pathname === '/api/workouts') return server.workouts;
    return [];
  });
  const user = userEvent.setup();
  render(<App />);
  const loads = () => api.requests.filter((r) => r.path === '/api/routine-progress').length;
  const midnight = () => {
    server.today = next;
    vi.setSystemTime(new Date('2026-10-15T15:01:00Z'));
  };
  return { user, server, loads, midnight };
}
const workout = {
  id: 3,
  version: 1,
  date: first,
  title: 'Morning legs',
  notes: '',
  feedback: null,
  sets: [{ exercise: 'Squat', machine_id: null, weight: 100, reps: 5, completed: true, rpe: null }],
};
const card = () => document.querySelector('[aria-label="Routine goals"]')!;
const editor = () => screen.findByRole('region', { name: 'New workout record' });
const cardShows = (text: RegExp) => waitFor(() => expect(card()).toHaveTextContent(text));

test("past midnight, today's routine opens with the new date and the new day's plan", async () => {
  const ui = mount();
  await cardShows(/Today's goal · 2026-10-15/);
  ui.midnight();
  await ui.user.click(screen.getByRole('button', { name: "Log with today's routine" }));
  const form = await editor();
  expect(within(form).getByLabelText('Workout date')).toHaveValue(next);
  expect(within(form).getByLabelText('Exercise name')).toHaveValue('Bench Press');
});

test('past midnight, a new journal waits for the new plan and still opens without the server', async () => {
  const ui = mount();
  await cardShows(/Today's goal · 2026-10-15/);
  ui.midnight();
  ui.server.down = true;
  await ui.user.click(at(screen.getAllByRole('button', { name: 'Log workout' }), 0));
  const form = await editor();
  expect(within(form).getByLabelText('Workout date')).toHaveValue(next);
  expect(within(form).getByLabelText('Exercise name'), 'never the old plan').toHaveValue('');
});

test('coming back on another date moves the day and the card to it', async () => {
  const ui = mount();
  await cardShows(/Today's goal · 2026-10-15/);
  ui.midnight();
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
  await cardShows(/Today's goal · 2026-10-16/);
  expect(screen.getByLabelText('Reference date')).toHaveValue(next);
});

test('coming back on another date keeps a day the user chose', async () => {
  const ui = mount();
  await cardShows(/Today's goal · 2026-10-15/);
  await ui.user.clear(screen.getByLabelText('Reference date'));
  await ui.user.type(screen.getByLabelText('Reference date'), '2026-09-01');
  ui.midnight();
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
  await cardShows(/Today's goal · 2026-10-16/);
  expect(screen.getByLabelText('Reference date')).toHaveValue('2026-09-01');
});

test('a saved cardio record shows on the card without a page change', async () => {
  const ui = mount('/?tab=cardio');
  await ui.user.click(await screen.findByRole('button', { name: 'Add cardio record' }));
  const dialog = screen.getByRole('dialog');
  await ui.user.type(within(dialog).getByRole('textbox', { name: 'Workout time minutes' }), '30');
  await ui.user.type(within(dialog).getByRole('textbox', { name: 'Distance km' }), '5');
  const before = ui.loads();
  await ui.user.click(within(dialog).getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(ui.loads()).toBeGreaterThan(before));
  await ui.user.click(screen.getByRole('radio', { name: 'Strength' }));
  await cardShows(/Cardio: 1 of 1 planned item done/);
});

test('a deleted workout updates the card once the undo time is over', async () => {
  const ui = mount();
  await cardShows(/Squat 2 sets/);
  await ui.user.click(await screen.findByRole('button', { name: 'Delete Morning legs' }));
  act(() => void vi.mocked(toastWithUndo).mock.lastCall?.[0].onExpire?.());
  await cardShows(/Squat 1 set /);
});

test('only the day log loads the routine; the dashboard loads it when a workout is logged', async () => {
  const ui = mount('/goals');
  await screen.findByRole('heading', { level: 1 });
  await openPage('Dashboard', ui.user);
  await waitFor(() => expect(screen.queryByText('Loading records…')).toBeNull());
  expect(ui.loads()).toBe(0);
  await ui.user.click(at(await screen.findAllByRole('button', { name: 'Log workout' }), 0));
  expect(within(await editor()).getByLabelText('Exercise name')).toHaveValue('Squat');
});
