import { screen, waitFor, within } from '@testing-library/react';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { autoRoutineInput, routineInput } from '../../shared/contract';
import { App } from './app';
import { json, mockApi } from './test/api';
import { openPage } from './test/nav';

vi.setConfig({ testTimeout: 60_000 });

type Row = Record<string, unknown> & { id: number; name: string; status: string };
const row = (id: number, name: string, start: string, status: string, extra = {}): Row => ({
  ...routineInput(1),
  id,
  name,
  start_date: start,
  schedule: [],
  status,
  ended_on: null,
  ...extra,
});
const active = row(3, 'Mistake', '2026-10-10', 'active');
const older = row(2, 'Old plan', '2026-09-01', 'replaced');

async function mount(rows: Row[], { fail = false } = {}) {
  let saved = rows;
  const api = mockApi(({ method, url, body }) => {
    const [, , name, id, action] = url.pathname.split('/');
    if (name === 'machines') return [{ id: 5, brand: 'Hammer', name: 'Leg Press' }];
    if (name !== 'routines') return [];
    if (method === 'POST' && !id) {
      saved = [
        { ...(body as Row), id: 9, schedule: [], status: 'active', ended_on: null },
        ...saved,
      ];
      return json({ id: 9 }, 201);
    }
    if (method !== 'GET' && fail) return json({ error: 'The database is resting' }, 503);
    if (method === 'DELETE') {
      saved = saved.filter((r) => r.id !== Number(id));
      return { ok: true };
    }
    if (action === 'end') {
      saved = saved.map((r) =>
        r.id === Number(id) ? { ...r, status: 'ended', ended_on: '2026-10-15' } : r,
      );
      return { ended_on: '2026-10-15' };
    }
    return structuredClone(id ? saved.find((r) => r.id === Number(id)) : saved);
  });
  const user = userEvent.setup();
  render(<App />);
  await openPage('Routine Builder');
  const item = async (name: string) => (await screen.findByText(name)).closest('li')!;
  return {
    user,
    item,
    open: async (name: string) => {
      await user.click(within(await item(name)).getByRole('button', { name: 'View plan' }));
      await screen.findByRole('region', { name });
    },
    press: (name: string) => user.click(screen.getByRole('button', { name })),
    writes: () => api.requests.filter((r) => r.method !== 'GET'),
    reads: (path: string) => api.requests.filter((r) => r.method === 'GET' && r.path === path),
  };
}

test('the list marks which routine is active, upcoming or ended (#753)', async () => {
  const ui = await mount([
    row(4, 'Next block', '2026-11-01', 'upcoming'),
    active,
    older,
    row(1, 'Stopped', '2026-08-01', 'ended', { ended_on: '2026-08-20' }),
  ]);
  expect(await ui.item('Mistake')).toHaveTextContent('Active');
  expect(await ui.item('Next block')).toHaveTextContent('Upcoming');
  expect(await ui.item('Stopped')).toHaveTextContent('Ended Aug 20, 2026');
  expect(await ui.item('Old plan')).not.toHaveTextContent(/Active|Upcoming|Ended/);
});

test('Delete names the routine that becomes active again, then removes the plan (#753)', async () => {
  const ui = await mount([active, older]);
  await ui.open('Mistake');
  await ui.press('Delete routine');
  const dialog = await screen.findByRole('dialog', { name: 'Delete “Mistake”?' });
  expect(dialog).toHaveTextContent(
    '“Old plan” (started Sep 1, 2026) becomes the active routine again.',
  );
  expect(dialog).toHaveTextContent('Your saved workouts stay.');
  await ui.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(ui.writes()).toHaveLength(0);

  await ui.press('Delete routine');
  await ui.user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete routine' }),
  );
  expect(await screen.findByText('Routine “Mistake” deleted.')).toBeInTheDocument();
  expect(ui.writes().map((r) => [r.method, r.path])).toEqual([['DELETE', '/api/routines/3']]);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByText('Mistake')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Mistake' })).toBeNull();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Create new routine' })).toHaveFocus(),
  );
});

test.each([
  ['no other routine has started', [active, row(4, 'Next', '2026-11-01', 'upcoming')]],
  ['the one before it was ended', [active, { ...older, status: 'ended' }]],
])('Delete says that no routine will be active when %s (#753)', async (_case, rows) => {
  const ui = await mount(rows);
  await ui.open('Mistake');
  await ui.press('Delete routine');
  expect(await screen.findByRole('dialog')).toHaveTextContent('No routine will be active.');
});

test('Delete of a replaced routine says which one stays active (#753)', async () => {
  const ui = await mount([active, older]);
  await ui.open('Old plan');
  expect(screen.queryByRole('button', { name: 'End routine' })).toBeNull();
  await ui.press('Delete routine');
  expect(await screen.findByRole('dialog')).toHaveTextContent(
    '“Mistake” (started Oct 10, 2026) stays the active routine.',
  );
});

test('End keeps the routine in the list as ended (#753)', async () => {
  const ui = await mount([active, older]);
  await ui.open('Mistake');
  await ui.press('End routine');
  const dialog = await screen.findByRole('dialog', { name: 'End “Mistake”?' });
  expect(dialog).toHaveTextContent('No routine will be active');
  await ui.user.click(within(dialog).getByRole('button', { name: 'End routine' }));
  expect(await screen.findByText('Routine “Mistake” ended.')).toBeInTheDocument();
  expect(ui.writes().map((r) => [r.method, r.path])).toEqual([['POST', '/api/routines/3/end']]);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await ui.item('Old plan')).not.toHaveTextContent('Active');
  expect(screen.getByText(/Ended Oct 15, 2026/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'End routine' })).toBeNull();
});

test('a failed delete keeps the routine and shows why (#753)', async () => {
  const ui = await mount([active], { fail: true });
  await ui.open('Mistake');
  await ui.press('Delete routine');
  await ui.user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete routine' }),
  );
  expect(await screen.findByText('The database is resting')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('region', { name: 'Mistake' })).toBeInTheDocument();
});

test('Duplicate and edit opens the form filled from the plan and saves a new routine (#753)', async () => {
  const plan = autoRoutineInput();
  const first = plan.splits[0]!.exercises[0]!;
  Object.assign(first, { machine_id: 404 });
  const ui = await mount([{ ...active, ...plan, id: 3, name: 'Mistake', weeks: undefined }]);
  await ui.open('Mistake');
  await ui.press('Duplicate and edit');
  expect(screen.getByRole('heading', { name: /^Step 1 of 4/ })).toHaveFocus();
  expect(screen.queryByRole('region', { name: 'Mistake' })).toBeNull();
  const name = screen.getByDisplayValue('Mistake');
  await ui.user.clear(name);
  await ui.user.type(name, 'Fixed');
  await ui.press('Next');
  await ui.press('Next');
  await ui.press('Next');
  await new Promise((resolve) => setTimeout(resolve, 450));
  await ui.press('Save routine');
  expect(await screen.findByText('Routine #9 saved.')).toBeInTheDocument();
  const [post] = ui.writes();
  expect(post).toMatchObject({ method: 'POST', path: '/api/routines' });
  const body = post!.body as typeof plan & Record<string, unknown>;
  expect(body.name).toBe('Fixed');
  expect(body.start_date).toBe(plan.start_date);
  expect(body.splits[0]!.exercises[0]).toMatchObject({
    exercise: first.exercise,
    sets: first.sets,
    weight: first.weight,
  });
  // The saved plan's own fields and a machine that is gone are not sent.
  expect(body.splits[0]!.exercises[0]).not.toHaveProperty('machine_id');
  for (const key of ['id', 'schedule', 'status', 'ended_on']) expect(body).not.toHaveProperty(key);
  expect(await ui.item('Mistake')).toBeInTheDocument();
});
