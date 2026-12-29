import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { App } from './app';
import { json, mockApi } from './test/api';
import { at } from './test/at';
import { repeatedWorkout, type SetRow, today, withLastSets, type Workout } from './workspace/model';

const set = (weight: number, over: Partial<SetRow> = {}): SetRow => ({
  exercise: 'Squat',
  machine_id: null,
  weight,
  reps: 5,
  notes: '',
  completed: true,
  rpe: null,
  ...over,
});
const last = {
  date: '2024-03-01',
  machine_id: 7,
  sets: [
    { weight: 100, reps: 5 },
    { weight: 105, reps: 4 },
  ],
};

function mount(workouts: Partial<Workout>[] = []) {
  const api = mockApi(({ method, url }) => {
    if (method === 'POST') return json({ id: 42, version: 1 }, 201);
    if (url.pathname === '/api/last-sets')
      return { last: url.searchParams.get('exercise') === 'Squat' ? last : null };
    if (url.pathname === '/api/routine-progress') return { today: today(), routine: null };
    if (url.pathname === '/api/workouts') return structuredClone(workouts);
    return [];
  });
  render(<App />);
  return { api, user: userEvent.setup() };
}
const weights = () =>
  screen.getAllByLabelText<HTMLInputElement>(/^Total weight/).map((input) => input.value);

test('choosing an exercise with history shows its last completed sets, and Use fills them in', async () => {
  const { api, user } = mount();
  await user.click(at(await screen.findAllByRole('button', { name: 'Log workout' }), 0));
  await user.type(await screen.findByLabelText(/Exercise name/), 'Squat');
  expect(
    await screen.findByText('Last time 2024-03-01 · 100 kg × 5 reps, 105 kg × 4 reps'),
  ).toBeVisible();
  const lookups = api.requests.filter((r) => r.url.pathname === '/api/last-sets');
  expect(
    lookups.map((r) => r.url.searchParams.get('exercise')),
    'the name is looked up once typing stops',
  ).toEqual(['Squat']);
  await user.click(screen.getByRole('button', { name: 'Use the last sets of Squat' }));
  await waitFor(() => expect(weights()).toEqual(['100', '105']));
});

test('Log again opens a new unsaved workout dated today with the copied sets', async () => {
  const { api, user } = mount([
    {
      id: 3,
      version: 2,
      date: today(),
      title: 'Leg day',
      notes: 'old note',
      sets: [set(100, { rpe: 9, notes: 'hard' }), set(105)],
    },
  ]);
  await user.click(await screen.findByRole('button', { name: 'Log Leg day again' }));
  await waitFor(() => expect(weights()).toEqual(['100', '105']));
  expect(screen.getByLabelText('Workout date')).toHaveValue(today());
  expect(within(document.body).queryByDisplayValue('old note')).toBeNull();
  expect(api.requests.filter((r) => r.method !== 'GET')).toHaveLength(0);
});

test('Use keeps finished sets, replaces planned ones and leaves other exercises alone', () => {
  const other = set(40, { exercise: 'Row' });
  const rows = [set(90), set(20, { completed: false }), set(20, { completed: false }), other];
  const next = withLastSets(rows, [0, 1, 2], last, new Set([7]));
  expect(next.map((s) => [s.exercise, s.weight, s.completed])).toEqual([
    ['Squat', 90, true],
    ['Squat', 105, false],
    ['Row', 40, true],
  ]);
  expect(at(next, 1).machine_id, 'the last machine is used when it still exists').toBe(7);
  expect(at(withLastSets(rows, [0, 1, 2], last, new Set()), 1).machine_id).toBeNull();
});

test('a repeated workout has no id, notes, effort or finished set, and a date title moves along', () => {
  const saved = {
    id: 3,
    version: 2,
    date: '2024-03-01',
    title: 'Leg day',
    notes: 'old',
    feedback: null,
    sets: [set(100, { machine_id: 9, rpe: 9, notes: 'hard' })],
  } as Workout;
  expect(repeatedWorkout(saved, '2024-03-08', new Set())).toEqual({
    date: '2024-03-08',
    title: 'Leg day',
    notes: '',
    feedback: null,
    sets: [set(100, { completed: false })],
  });
});
