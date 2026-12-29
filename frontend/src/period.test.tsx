import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { App } from './app';
import { toastWithUndo } from './components/toasts/toasts';
import { deferred, fixClock, flushRenders, mockApi } from './test/api';
import { at, defined } from './test/at';
import { queryLive } from './test/live';

// #584: a delete waits for its Undo toast; the test lets that window end by hand.
vi.mock('./components/toasts/toasts', () => ({ toastWithUndo: vi.fn() }));
const lastUndo = () => {
  const options = vi.mocked(toastWithUndo).mock.lastCall?.[0];
  if (!options) throw new Error('no undo toast was shown');
  return options;
};
/** Lets the undo window of the last delete end, which sends the DELETE. */
const expireDelete = () => act(() => lastUndo().onExpire?.());

type Workout = {
  id: number;
  date: string;
  title: string;
  notes: string;
  sets: { exercise: string; machine_id: null; weight: number | string; reps: number }[];
};
const workout = (id: number, date: string, weight: number | string = 100): Workout => ({
  id,
  date,
  title: `Record ${id}`,
  notes: '',
  sets: [{ exercise: 'Squat', machine_id: null, weight, reps: 10 }],
});

// Ported from backend/test/period-ui.test.ts (vm hook harness) to a real DOM.
function mount(initial: Workout[] = []) {
  fixClock();
  let records = structuredClone(initial);
  let holdWorkouts: Promise<void> | undefined;
  let holdMutation: Promise<void> | undefined;
  const api = mockApi(async ({ method, url, body }) => {
    const id = Number(url.pathname.split('/').at(-1));
    if (method === 'PUT' || method === 'DELETE') {
      const pending = holdMutation;
      holdMutation = undefined;
      await pending;
    }
    if (method === 'PUT')
      records = records.map((w) => (w.id === id ? { ...(body as Workout), id } : w));
    else if (method === 'DELETE') records = records.filter((w) => w.id !== id);
    // #749: the calendar and the previous period of the cards read one row a day; these reads never take the hold.
    if (url.pathname === '/api/workouts/activity')
      return records
        .filter(
          (w) => w.date >= url.searchParams.get('from')! && w.date <= url.searchParams.get('to')!,
        )
        .map((w) => ({
          date: w.date,
          volume: w.sets.reduce((n, s) => n + Number(s.weight) * s.reps, 0),
          sets: w.sets.length,
        }));
    if (url.pathname !== '/api/workouts') return [];
    if (method === 'GET') {
      const pending = holdWorkouts;
      holdWorkouts = undefined;
      await pending;
    }
    return records
      .filter(
        (w) => w.date >= url.searchParams.get('from')! && w.date <= url.searchParams.get('to')!,
      )
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  });
  const user = userEvent.setup();
  render(<App />);
  const workoutQueries = () =>
    api.requests
      .filter((r) => r.method === 'GET' && r.path.startsWith('/api/workouts?'))
      .map((r) => r.path);
  return {
    user,
    flush: () => flushRenders(api),
    requests: api.requests,
    workoutQueries,
    writes: () => api.requests.filter((r) => r.method !== 'GET'),
    holdNextWorkouts() {
      const gate = deferred();
      holdWorkouts = gate.promise;
      return gate;
    },
    holdNextMutation() {
      const gate = deferred();
      holdMutation = gate.promise;
      return gate;
    },
    async select(period: string, anchor: string) {
      const before = workoutQueries().length;
      // jsdom date inputs do not accept typed keys; set the value as the browser would.
      fireEvent.change(screen.getByLabelText('Reference date'), { target: { value: anchor } });
      await user.click(screen.getByRole('radio', { name: period }));
      await waitFor(() => expect(workoutQueries().length).toBeGreaterThan(before));
    },
  };
}
const stat = (label: string) => {
  const card = screen
    .getAllByText(
      (_, el) =>
        el !== null &&
        ['stat', 'kpi-card'].includes(el.getAttribute('data-slot') ?? '') &&
        el.textContent.startsWith(label),
    )
    .at(0)!;
  return card.querySelector('[data-slot=stat-value], [data-slot=kpi-value]')!.textContent;
};
const chart = () =>
  `Volume by period: ${[...document.querySelectorAll('[data-slot=volume-chart] tbody tr')]
    .map(
      (tr) =>
        `${tr.querySelector('th')!.textContent} ${tr.querySelector('td')!.textContent.replace(' kg', 'kg')}`,
    )
    .join(', ')}`;
const rows = () => [...document.querySelectorAll('[data-slot=workout-row]')];
const loaded = () => waitFor(() => expect(screen.queryByText('Loading records…')).toBeNull());

test('default date is today in Asia/Seoul even on a UTC device', async () => {
  mount();
  expect(screen.getByLabelText('Reference date')).toHaveValue('2026-10-15');
  await loaded();
});

for (const outcome of ['success', 'failure'] as const) {
  test(`an older period's delayed ${outcome} cannot overwrite the latest results`, async () => {
    const ui = mount([workout(1, '2024-02-29', 100), workout(2, '2024-03-01', 200)]);
    await loaded();
    await ui.select('1 day', '2024-02-28');
    const older = ui.holdNextWorkouts();
    await ui.select('1 day', '2024-02-29');
    await ui.select('1 day', '2024-03-01');
    await waitFor(() => expect(stat('Total volume')).toBe('2,000kg'));
    if (outcome === 'success') older.resolve();
    else older.reject(new Error('Old period failed'));
    await older.promise.catch(() => undefined);
    await ui.flush();
    expect(stat('Total volume')).toBe('2,000kg');
    expect(stat('Workout days')).toBe('1 day');
    expect(stat('Completed sets')).toBe('1 set');
    expect(chart()).toMatch(/2,000kg/);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('Record 2');
    expect(queryLive('alert')).toBeNull();
  });
}

test('an older response cannot clear loading while the latest period is still pending', async () => {
  const ui = mount([workout(1, '2024-02-29', 100), workout(2, '2024-03-01', 200)]);
  await loaded();
  await ui.select('1 day', '2024-02-28');
  const older = ui.holdNextWorkouts();
  await ui.select('1 day', '2024-02-29');
  const latest = ui.holdNextWorkouts();
  await ui.select('1 day', '2024-03-01');
  older.resolve();
  await ui.flush();
  expect(screen.getAllByText('Loading records…')).toHaveLength(1);
  latest.resolve();
  await waitFor(() => expect(stat('Total volume')).toBe('2,000kg'));
  expect(rows()).toHaveLength(1);
});

test('the records form a named list with edit and delete on each row', async () => {
  const ui = mount([workout(1, '2024-03-01', 200)]);
  await loaded();
  await ui.select('1 day', '2024-03-01');
  const list = await screen.findByRole('list', { name: 'Workout records' });
  const row = within(list).getAllByRole('listitem')[0];
  expect(within(defined(row)).getByRole('button', { name: 'Edit' })).toBeEnabled();
  expect(within(defined(row)).getByRole('button', { name: 'Delete Record 1' })).toBeEnabled();
});

// #584: a delete hides the row and waits for its Undo toast; when the window ends and the request
// finishes, the selected period refetches without the record.
test('a delayed delete hides the row at once, then refreshes the selected period', async () => {
  const ui = mount([
    workout(1, '2024-02-29', 100),
    workout(2, '2024-03-01', 200),
    workout(3, '2024-03-02', 300),
  ]);
  await loaded();
  await ui.select('1 day', '2024-02-29');
  await waitFor(() => expect(rows()).toHaveLength(1));
  const pending = ui.holdNextMutation();
  await ui.user.click(screen.getByRole('button', { name: 'Delete Record 1' }));
  expect(rows()).toHaveLength(0);
  expect(ui.writes()).toHaveLength(0);
  const requestCount = ui.workoutQueries().length;
  expireDelete();
  await waitFor(() => expect(ui.writes()).toHaveLength(1));
  pending.resolve();
  await waitFor(() => expect(ui.workoutQueries()).toHaveLength(requestCount + 1));
  expect(ui.workoutQueries().at(-1)).toBe('/api/workouts?from=2024-02-29&to=2024-02-29');
  await waitFor(() => expect(stat('Total volume')).toBe('0kg'));
  expect(queryLive('alert')).toBeNull();
});

const ranges = [
  ['1 day', '2024-02-29', '2024-02-29', '2024-02-29'],
  ['1 week', '2024-12-30', '2024-12-30', '2025-01-05'],
  ['1 week', '2025-01-05', '2024-12-30', '2025-01-05'],
  ['1 month', '2024-02-29', '2024-02-01', '2024-02-29'],
  ['1 month', '2025-12-31', '2025-12-01', '2025-12-31'],
  ['4 weeks', '2024-03-01', '2024-02-03', '2024-03-01'],
  ['12 weeks', '2025-01-05', '2024-10-14', '2025-01-05'],
];
for (const [period, anchor, from, to] of ranges) {
  test(`${period} at ${anchor} requests inclusive ${from} through ${to}`, async () => {
    const ui = mount();
    await loaded();
    await ui.select(defined(period), defined(anchor));
    expect(ui.workoutQueries().at(-1)).toBe(`/api/workouts?from=${from}&to=${to}`);
    await loaded();
    expect(chart()).toMatch(/0kg/);
    expect(stat('Workout days')).toBe('0 days');
    expect(stat('Completed sets')).toBe('0 sets');
    expect(stat('Total volume')).toBe('0kg');
    expect(
      screen.getAllByRole('heading', { level: 3, name: 'Log your first record' }),
    ).toHaveLength(1);
  });
  test(`${period} graph and totals include both endpoints and exclude adjacent dates`, async () => {
    const adjacent = (date: string, offset: number) => {
      const value = new Date(date + 'T00:00:00Z');
      value.setUTCDate(value.getUTCDate() + offset);
      return value.toISOString().slice(0, 10);
    };
    const ui = mount([
      workout(1, defined(from), 100),
      workout(2, defined(to), 200),
      workout(3, adjacent(defined(from), -1), 900),
      workout(4, adjacent(defined(to), 1), 900),
    ]);
    await loaded();
    await ui.select(defined(period), defined(anchor));
    await waitFor(() => expect(stat('Total volume')).toBe('3,000kg'));
    expect(stat('Workout days')).toBe(from === to ? '1 day' : '2 days');
    expect(stat('Completed sets')).toBe('2 sets');
    const plotted = [...chart().matchAll(/([\d,.]+)kg/g)].reduce(
      (sum, match) => sum + Number(at(match, 1).replaceAll(',', '')),
      0,
    );
    expect(plotted).toBe(3000);
    expect(rows()).toHaveLength(2);
  });
}

test('period statistics and graph combine same-day sessions and refresh after edit/delete', async () => {
  const first = workout(1, '2024-02-28', '100.25');
  first.sets.push({ exercise: 'Row', machine_id: null, weight: 50, reps: 8 });
  const ui = mount([
    first,
    workout(2, '2024-02-28', 20),
    workout(3, '2024-02-29', 40),
    workout(4, '2024-03-01', 900),
  ]);
  await loaded();
  await ui.select('1 week', '2024-02-29');
  // Move to a single month to exclude March 1 and include the leap day.
  await ui.select('1 month', '2024-02-29');
  await waitFor(() => expect(stat('Total volume')).toBe('2,002.5kg'));
  expect(stat('Workout days')).toBe('2 days');
  expect(stat('Completed sets')).toBe('4 sets');
  expect(chart()).toMatch(/2,002.5kg/);
  expect(rows()).toHaveLength(3);
  expect(rows()[0]).toHaveTextContent('Record 3');
  await ui.user.click(within(rows()[0] as HTMLElement).getByRole('button', { name: 'Edit' }));
  const dialog = screen.getByRole('region', { name: 'Edit workout journal' });
  const weight = within(dialog).getAllByRole<HTMLInputElement>('textbox', {
    name: 'Total weight kg',
  })[0];
  await ui.user.clear(defined(weight));
  await ui.user.type(defined(weight), '60');
  await ui.user.click(within(dialog).getByRole('button', { name: /Save/ }));
  await waitFor(() => expect(stat('Total volume')).toBe('2,202.5kg'));
  expect(chart()).toMatch(/2,202.5kg/);
  await ui.user.click(screen.getByRole('button', { name: 'Delete Record 3' }));
  expireDelete();
  await waitFor(() => expect(stat('Total volume')).toBe('1,602.5kg'));
  expect(stat('Workout days')).toBe('1 day');
  expect(stat('Completed sets')).toBe('3 sets');
  expect(chart()).toMatch(/1,602.5kg/);
  expect(rows()).toHaveLength(2);
  for (const id of [1, 2]) {
    await ui.user.click(screen.getByRole('button', { name: `Delete Record ${id}` }));
    expireDelete();
    await waitFor(() => expect(rows()).toHaveLength(2 - id));
  }
  await waitFor(() => expect(stat('Workout days')).toBe('0 days'));
  expect(stat('Completed sets')).toBe('0 sets');
  expect(stat('Total volume')).toBe('0kg');
  expect(chart()).not.toMatch(/[1-9][\d,.]*kg/);
});

test('a delayed edit keeps the page blocked until it finishes, then the new period loads', async () => {
  const ui = mount([
    workout(1, '2024-02-29', 100),
    workout(2, '2024-03-01', 200),
    workout(3, '2024-03-02', 300),
  ]);
  await loaded();
  await ui.select('1 day', '2024-02-29');
  await waitFor(() => expect(rows()).toHaveLength(1));
  const pending = ui.holdNextMutation();
  await ui.user.click(screen.getByRole('button', { name: 'Edit' }));
  const dialog = screen.getByRole('region', { name: /Edit workout journal/ });
  const weight = within(dialog).getAllByRole<HTMLInputElement>('textbox', {
    name: 'Total weight kg',
  })[0];
  await ui.user.clear(defined(weight));
  await ui.user.type(defined(weight), '150');
  await ui.user.click(within(dialog).getByRole('button', { name: /Save/ }));
  expect(screen.queryByRole('radio', { name: '1 month' })).toBeNull();
  await ui.user.keyboard('{Escape}');
  expect(screen.getByRole('region', { name: /Edit workout journal/ })).toBeInTheDocument();
  pending.resolve();
  await waitFor(() =>
    expect(screen.queryByRole('region', { name: /Edit workout journal/ })).toBeNull(),
  );
  await ui.select('1 month', '2024-03-01');
  await waitFor(() => expect(stat('Total volume')).toBe('5,000kg'));
  expect(rows()).toHaveLength(2);
  expect(queryLive('alert')).toBeNull();
});

// #586: the volume chart is the shared bar chart; its table carries one value per bucket.
test('volume chart lists one bar per day of the week with its volume and no hint once there are records', async () => {
  const ui = mount([workout(1, '2024-02-26', 100), workout(2, '2024-02-28', 200)]);
  await loaded();
  await ui.select('1 week', '2024-02-29');
  await waitFor(() => expect(stat('Total volume')).toBe('3,000kg'));
  const table = document.querySelector('[data-slot=volume-chart] table')!;
  expect([...table.querySelectorAll('tbody tr')].map((tr) => tr.textContent)).toEqual([
    'Mon1,000 kg',
    'Tue0 kg',
    'Wed2,000 kg',
    'Thu0 kg',
    'Fri0 kg',
    'Sat0 kg',
    'Sun0 kg',
  ]);
  expect(screen.queryByText('The chart fills in from your first record')).toBeNull();
});

test('volume chart shows 12 weekly bars for 12 weeks and a hint while empty', async () => {
  const ui = mount();
  await loaded();
  expect(screen.getByText('The chart fills in from your first record')).toBeInTheDocument();
  await ui.select('12 weeks', '2025-01-05');
  await loaded();
  await waitFor(() =>
    expect(document.querySelectorAll('[data-slot=volume-chart] tbody tr')).toHaveLength(12),
  );
});

// #586: the previous period of the same length feeds the change on the cards.
test('volume card shows the change from the previous period with a sparkline', async () => {
  const ui = mount([workout(1, '2024-02-21', 100), workout(2, '2024-02-28', 200)]);
  await loaded();
  await ui.select('1 week', '2024-02-29');
  await waitFor(() => expect(stat('Total volume')).toBe('2,000kg'));
  const card = screen
    .getAllByText(
      (_, el) =>
        el?.getAttribute('data-slot') === 'kpi-card' && /Total volume/.test(el.textContent),
    )
    .at(0)!;
  await waitFor(() =>
    expect(card.querySelector('[data-slot=kpi-change]')?.textContent).toBe(
      '▲Up: 100% vs previous period',
    ),
  );
  expect(card.querySelector('[data-slot=sparkline]')).toHaveAccessibleName(
    'Volume by period, 7 points',
  );
});

// #101: the workout list card moved to the common Card, Badge and EmptyState.
test('workout list card names its count, links to the journal and starts a record when empty', async () => {
  const ui = mount([workout(1, '2026-10-13', 100), workout(2, '2026-10-15', 100)]);
  await loaded();
  expect(screen.getByRole('heading', { level: 2, name: 'Workout records 2' })).toBeInTheDocument();
  await ui.user.click(screen.getByRole('button', { name: 'All records' }));
  await waitFor(() => expect(window.location.pathname).toBe('/'));
  expect(screen.queryByRole('button', { name: 'All records' })).toBeNull();
  await ui.select('1 day', '2026-10-14');
  await loaded();
  const empty = screen.getByRole('heading', { level: 3, name: 'Log your first record' });
  expect(screen.getByRole('heading', { level: 2, name: 'Workout records 0' })).toBeInTheDocument();
  await ui.user.click(
    within(empty.closest('[data-slot=empty-state]') as HTMLElement).getByRole('button', {
      name: 'Log workout',
    }),
  );
  expect(screen.getByRole('region', { name: 'New workout record' })).toBeInTheDocument();
});

// #381, #584: a double click on Delete hides the row once and sends one DELETE, not a second one that would answer 404.
test('double-clicking delete sends one DELETE', async () => {
  const ui = mount([workout(1, '2024-03-01', 200)]);
  await loaded();
  await ui.select('1 day', '2024-03-01');
  const pending = ui.holdNextMutation();
  await ui.user.dblClick(await screen.findByRole('button', { name: 'Delete Record 1' }));
  expect(vi.mocked(toastWithUndo)).toHaveBeenCalledTimes(1);
  expireDelete();
  pending.resolve();
  await waitFor(() => expect(rows()).toHaveLength(0));
  await waitFor(() => expect(ui.requests.filter((r) => r.method === 'DELETE')).toHaveLength(1));
  expect(queryLive('alert')).toBeNull();
});

// #655: the card shows its title once and has no legend for a single series.
test('the volume card has one visible title and no legend', async () => {
  mount([workout(1, '2024-02-26', 100)]);
  await loaded();
  const card = screen
    .getByRole('heading', { level: 2, name: 'Training volume' })
    .closest('[data-slot=card]')!;
  expect(card.querySelector('[data-slot=card-action]')).toBeNull();
  expect(card.querySelector('figure')).toHaveClass('[&_figcaption]:sr-only');
});

test('Undo brings a deleted journal back and sends nothing', async () => {
  const ui = mount([workout(1, '2024-02-29', 100)]);
  await loaded();
  await ui.select('1 day', '2024-02-29');
  await waitFor(() => expect(rows()).toHaveLength(1));
  await ui.user.click(screen.getByRole('button', { name: 'Delete Record 1' }));
  expect(rows()).toHaveLength(0);
  expect(lastUndo().message).toBe('Deleted "Record 1"');
  act(() => lastUndo().onUndo());
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(ui.writes()).toHaveLength(0);
});

// #735: a delete refetches the list six seconds later, while the user may read another record.
test('an open record stays open while the list refetches', async () => {
  const ui = mount([workout(1, '2026-10-15'), workout(2, '2026-10-14')]);
  await loaded();
  await screen.findByText('Record 2');
  const row = rows().find((r) => r.textContent.includes('Record 2'))!;
  const details = row.querySelector('details')!;
  details.open = true;
  const summary = details.querySelector('summary')!;
  await ui.user.click(screen.getByRole('button', { name: 'Delete Record 1' }));
  summary.focus();
  const refetch = ui.holdNextWorkouts();
  expireDelete();
  await waitFor(() => expect(screen.getByText('Loading records…')).toHaveClass('sr-only'));
  expect(document.querySelector('[aria-label="Workout record list"]')).toBeNull();
  expect(details.isConnected).toBe(true);
  refetch.resolve();
  await loaded();
  expect(details.isConnected).toBe(true);
  expect(details.open).toBe(true);
  expect(summary).toHaveFocus();
  expect(rows()).toEqual([row]);
});
