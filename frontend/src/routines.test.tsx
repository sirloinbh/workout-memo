import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { autoRoutineInput, routineInput } from '../../shared/contract';
import { App } from './app';
import { bodyPartLabel } from './labels';
import { newPlan } from './routines/model';
import { deferred, json, mockApi } from './test/api';
import { at, defined } from './test/at';
import { getLive, queryLive } from './test/live';
import { fullMenu, openPage } from './test/nav';

// The editor tests drive a long multi-step form; under CPU load a single one has taken over
// the shared 15 s limit, so this file allows a minute per test (#380).
vi.setConfig({ testTimeout: 60_000 });

// Ported from backend/test/routines-ui.test.ts (vm hook harness) to a real DOM.
// Like the legacy harness, forms are submitted with fireEvent.submit, which skips
// native constraint validation (required fields) exactly as calling onSubmit did.
type Plan = ReturnType<typeof routineInput>;

function mount(failPost = false, failReadAfterPost = false, initialPlan: Plan = routineInput()) {
  vi.stubGlobal('confirm', () => true);
  let saved = { ...structuredClone(initialPlan), id: 27, schedule: [] };
  const api = mockApi(({ method, url, body }) => {
    const pathname = url.pathname;
    if (
      failReadAfterPost &&
      pathname === '/api/routines/27' &&
      api.requests.some((r) => r.method === 'POST')
    )
      return json({ error: 'Lookup after save failed' }, 503);
    if (pathname === '/api/routines' && method === 'POST') {
      if (failPost) return json({ error: 'Check the rest weekdays and workouts per week' }, 400);
      saved = { ...(body as Plan), id: 27, schedule: [] };
      return json({ id: 27 }, 201);
    }
    if (pathname === '/api/machines') return [{ id: 5, brand: 'Hammer', name: 'Leg Press' }];
    const data =
      pathname === '/api/routines' ? [saved] : pathname === '/api/routines/27' ? saved : [];
    return structuredClone(data);
  });
  const user = userEvent.setup();
  render(<App />);
  const requests = api.requests;
  const text = (el: Element = document.body) => el.textContent ?? '';
  const labels = (label: string) =>
    [...document.querySelectorAll('label')].filter((el) => text(el).trim().startsWith(label));
  async function click(label: string) {
    const button = (await screen.findAllByRole('button', { name: label }))[0];
    expect(button, `User can access ${label}`).toBeEnabled();
    await user.click(defined(button));
  }
  async function change(label: string, value: string, index = 0, checked?: boolean) {
    const item = labels(label)[index];
    expect(item, `Input label ${label} #${index} exists`).toBeTruthy();
    // #102: rest days use the common Checkbox, a button with role="checkbox".
    const box = defined(item).querySelector<HTMLElement>('[role="checkbox"]');
    if (box) {
      if ((box.getAttribute('aria-checked') === 'true') !== checked) await user.click(box);
      expect(box).toHaveAttribute('aria-checked', String(checked));
      return;
    }
    const input = defined(item).querySelector<HTMLInputElement | HTMLSelectElement>(
      'input, select',
    )!;
    expect(input).toBeTruthy();
    if (input instanceof HTMLInputElement && input.type === 'checkbox') {
      if (input.checked !== checked) await user.click(input);
      expect(input.checked).toBe(checked);
    } else fireEvent.change(input, { target: { value } });
  }
  const form = () => document.querySelectorAll('form');
  function submit() {
    expect(form()[0]).toBeTruthy();
    fireEvent.submit(at(form(), 0));
  }
  // #105: the form has four steps. A submit before the last one moves on.
  const heading = () => screen.getByRole('heading', { name: /^Step \d of 4/ });
  function next() {
    const before = heading().textContent;
    submit();
    expect(heading().textContent, 'Next moves to the following step').not.toBe(before);
  }
  async function toStep(n: number) {
    while (Number(/^Step (\d)/.exec(heading().textContent)![1]) < n) next();
    while (Number(/^Step (\d)/.exec(heading().textContent)![1]) > n) await click('Previous');
  }
  // Saving right after reaching the last step is ignored as a double tap on Next.
  async function save() {
    await new Promise((resolve) => setTimeout(resolve, 450));
    submit();
  }
  const nonGet = () => requests.filter((r) => r.method !== 'GET');
  return {
    requests,
    user,
    text,
    // Looks text up by the element that shows it, the way a user reads the screen.
    shows: (pattern: RegExp) => screen.queryAllByText(pattern),
    labels,
    click,
    change,
    submit,
    form,
    nonGet,
    heading,
    next,
    toStep,
    save,
  };
}
async function openRoutines() {
  await openPage('Routine Builder');
  await screen.findByRole('button', { name: 'Create new routine' });
}
// #88: new routines start in cycle mode with default body parts. Tests of the weekday
// form switch the mode (step 2) and clear the prefilled parts of split 1 (step 3).
async function clearParts() {
  while (screen.queryByRole('button', { name: 'Delete split 1 body part 1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete split 1 body part 1' }));
}
async function weekdaySchedule(ui: ReturnType<typeof mount>) {
  await ui.change('Workout schedule type', 'weekday');
  await ui.change('Workouts per week', '3');
  for (const day of ['Sun', 'Tue', 'Thu', 'Sat']) await ui.change(day, '', 0, true);
}
// The UI offers 이두·삼두 instead of the legacy 팔 (#88).
const offered = (parts: string[]) => parts.map((p) => (p === '팔' ? '이두' : p));
// A save is finished once the form has left its saving state.
const saveSettled = () =>
  waitFor(() => expect(screen.getByRole('button', { name: 'Create new routine' })).toBeEnabled());

test('routine screen re-queries saved plans and displays all 12 manual weeks with distinct deloads', async () => {
  const ui = mount();
  await openRoutines();
  expect(ui.requests.some((r) => r.path === '/api/routines' && r.method === 'GET')).toBe(true);
  await waitFor(() => expect(ui.shows(/Manual 12-week routine/).length).toBeGreaterThan(0));
  await ui.click('View plan');
  await waitFor(() => expect(document.querySelector('article')).not.toBeNull());
  for (let week = 1; week <= 12; week++)
    expect(ui.shows(new RegExp(`Week ${week}(?!\\d)`)).length).toBeGreaterThan(0);
  for (const week of [4, 8, 12]) {
    const row = [...document.querySelectorAll('tr, li, article, section')].filter(
      (el) =>
        new RegExp(`Week ${week}(?!\\d)`).test(ui.text(el)) &&
        /Deload/.test(ui.text(el)) &&
        !/(?:^|\D)Week 1(?!\d)/.test(ui.text(el)),
    );
    expect(row.length, `Week ${week} has its own deload label`).toBeGreaterThan(0);
  }
  expect(ui.shows(/7\.25/).length).toBeGreaterThan(0);
  expect(ui.shows(/100\.25/).length).toBeGreaterThan(0);
  for (const part of ['가슴', '등', '어깨', '팔', '하체-앞', '하체-뒤', '복근'])
    expect(ui.text()).toContain(bodyPartLabel(part));
  expect(
    (ui.text().match(/Chest/g) ?? []).length,
    'Repeated body parts remain visible',
  ).toBeGreaterThanOrEqual(3);
  expect(ui.nonGet(), 'Viewing a plan must not create workouts or achievement goals').toHaveLength(
    0,
  );
  // A fresh mount has no component state and must recover the same server plan.
  cleanup();
  const reopened = mount();
  await openRoutines();
  await waitFor(() => expect(reopened.shows(/Manual 12-week routine/).length).toBeGreaterThan(0));
});

for (const failRead of [false, true]) {
  test(`routine form saves explicit schedule, duplicate parts, baselines and every manual week; follow-up read failure=${failRead}`, async () => {
    const ui = mount(false, failRead);
    const expected = routineInput(1);
    expected.name = 'New routine 27';
    expected.weeks[7] = { week: 8, kind: 'deload', amount: 1, deload_metric: 'sets' };
    expected.weeks[11] = { week: 12, kind: 'deload', amount: 3, deload_metric: 'reps' };
    at(expected.splits, 0).body_parts = offered(at(expected.splits, 0).body_parts);
    await openRoutines();
    await ui.click('Create new routine');
    // #28 rule change: new routines default to automatic targets; this test covers manual mode.
    await ui.change('Weekly goal mode', 'manual');
    await ui.change('Routine name', expected.name);
    await ui.change('Start date', expected.start_date);
    ui.next();
    await weekdaySchedule(ui);
    ui.next();
    await clearParts();
    for (const part of at(expected.splits, 0).body_parts)
      await ui.click(`Add ${bodyPartLabel(part)}`);
    await ui.click('Add exercise');
    for (const [i, ex] of at(expected.splits, 0).exercises.entries()) {
      await ui.change('Exercise name', ex.exercise, i);
      await ui.change('Reference sets', String(ex.sets), i);
      await ui.change(
        'Reference total weight (kg, including machine base weight)',
        String(ex.weight),
        i,
      );
      await ui.change('Reference reps', String(ex.reps), i);
    }
    ui.next();
    expect(ui.heading()).toHaveTextContent('Step 4 of 4 · Weekly goals');
    // Select inputs contain option text, so select the control within its week fieldset.
    for (const w of expected.weeks) {
      const field = [...document.querySelectorAll('fieldset')].filter((el) =>
        ui.text(el).startsWith(`Week ${w.week}`),
      )[0];
      expect(field).toBeTruthy();
      fireEvent.change(defined(field).querySelector('select')!, {
        target: { value: w.deload_metric ?? w.kind },
      });
      await ui.change(
        w.kind === 'deload' ? 'Decrease amount' : 'Increase amount',
        String(w.amount),
        w.kind === 'deload' ? w.week / 4 - 1 : w.week - 1 - Math.floor(w.week / 4),
      );
    }
    await ui.save();
    await saveSettled();
    const post = ui.requests.find((r) => r.method === 'POST');
    expect(post).toBeTruthy();
    // #28: the form now states the mode explicitly; manual plans keep every manual week.
    expect(post!.body).toEqual({ ...expected, progression: 'manual', schedule_mode: 'weekday' });
    expect(ui.requests.some((r) => r.path === '/api/routines/27')).toBe(true);
    if (failRead)
      await waitFor(() => expect(ui.shows(/Lookup after save failed/).length).toBeGreaterThan(0));
    expect(ui.shows(/7\.25/).length).toBeGreaterThan(0);
    expect(ui.shows(/100\.25/).length).toBeGreaterThan(0);
    expect(ui.shows(/Week 12 · Deload/).length).toBeGreaterThan(0);
    expect(ui.form(), 'Successful save closes the draft').toHaveLength(0);
    expect(ui.nonGet()).toHaveLength(1);
    expect(ui.shows(/Routine #27 saved/).length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('status').some((el) => /Routine #27 saved/.test(el.textContent)),
    ).toBe(true);
    if (failRead) expect(ui.shows(/Lookup after save failed/).length).toBeGreaterThan(0);
    else {
      // Use the actual posted plan, not the default fixture, in a new component session.
      cleanup();
      const reopened = mount(false, false, post!.body as Plan);
      await openRoutines();
      await reopened.click('View plan');
      await waitFor(() => expect(reopened.shows(/New routine 27/).length).toBeGreaterThan(0));
      expect(reopened.requests.some((r) => r.path === '/api/routines/27')).toBe(true);
      expect(
        reopened.shows(/No split · Start date 2024-02-29 · 3 workouts\/week/).length,
      ).toBeGreaterThan(0);
      expect(reopened.text()).toContain(
        at(expected.splits, 0).body_parts.map(bodyPartLabel).join(' → '),
      );
      expect(reopened.shows(/Week 5 · Total weight kg \+7\.25/).length).toBeGreaterThan(0);
      expect(reopened.shows(/Week 8 · Deload · Sets -1/).length).toBeGreaterThan(0);
      expect(reopened.shows(/Week 12 · Deload · Reps -3/).length).toBeGreaterThan(0);
      expect(reopened.nonGet()).toHaveLength(0);
    }
  });
}

test('routine editor exposes all five splits and keeps a failed save available for correction', async () => {
  const ui = mount(true);
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'Preserved after failure');
  ui.next();
  for (const n of [1, 2, 3, 4, 5]) {
    await ui.change('Split type', String(n));
    ui.next();
    expect(
      [...document.querySelectorAll('label')].filter((el) => ui.text(el).trim() === 'Split name'),
    ).toHaveLength(n);
    await ui.click('Previous');
  }
  ui.next();
  // #88: the 5-day split fills split 1 with Chest (가슴); the clicks add two more occurrences.
  await ui.click('Add Chest');
  await ui.click('Add Chest');
  ui.next();
  await ui.save();
  await waitFor(() =>
    expect(ui.shows(/Check the rest weekdays and workouts per week/).length).toBeGreaterThan(0),
  );
  // #102: the failure is an AlertBanner, announced at once. #105: inside the form, on step 4.
  expect(getLive('alert')).toHaveTextContent('Check the rest weekdays and workouts per week');
  expect(ui.form()[0]).toContainElement(getLive('alert'));
  await saveSettled();
  expect(ui.form()).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Save routine' })).toBeEnabled();
  const posted = ui.requests.find((r) => r.method === 'POST')!.body as Plan;
  expect(posted.split_count).toBe(5);
  expect(at(posted.splits, 0).body_parts).toEqual(['가슴', '가슴', '가슴']);
  // #105: earlier steps keep what was entered and are one tap away.
  await ui.click('1. Basics');
  expect(ui.heading()).toHaveTextContent('Step 1 of 4 · Basics');
  expect(screen.getByRole('textbox', { name: 'Routine name' })).toHaveValue(
    'Preserved after failure',
  );
  // Cancelling closes the draft and its error with it.
  await ui.click('Cancel');
  expect(queryLive('alert')).toBeNull();
});

test('new routine requires explicit manual amounts and removes only the selected duplicate body part', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Weekly goal mode', 'manual');
  await ui.toStep(4);
  for (let week = 1; week <= 12; week++) {
    const field = [...document.querySelectorAll('fieldset')].filter((el) =>
      ui.text(el).startsWith(`Week ${week}`),
    )[0];
    expect(field).toBeTruthy();
    const amount = defined(field).querySelector('input')!;
    expect(amount.value, `Week ${week} has no automatic change amount`).toBe('');
    if (week % 4 === 0) {
      expect(ui.text(field)).toMatch(/Deload/);
      expect(defined(field).querySelector('select')!.value).toBe('');
    }
  }
  await ui.toStep(3);
  await clearParts();
  await ui.click('Add Chest');
  await ui.click('Add Back');
  await ui.click('Add Chest');
  await ui.click('Delete split 1 body part 1');
  const partList = [...document.querySelectorAll('ol')].filter((el) =>
    ui.text(el).includes('Delete'),
  )[0];
  expect(partList).toBeTruthy();
  expect(
    [...defined(partList).querySelectorAll('li')].map((el) =>
      ui.text(el).replace('Delete', '').trim(),
    ),
    'Removing one occurrence preserves the other occurrence and order',
  ).toEqual(['Back', 'Chest']);
  expect(ui.nonGet()).toHaveLength(0);
});

test('new routines default to automatic double progression with a 12-week preview', async () => {
  const expected = { ...autoRoutineInput(), schedule_mode: 'weekday' as const };
  at(expected.splits, 0).body_parts = offered(at(expected.splits, 0).body_parts);
  const ui = mount(false, false, expected as unknown as Plan);
  await openRoutines();
  await ui.click('Create new routine');
  const mode = ui.labels('Weekly goal mode')[0];
  expect(mode, 'the form offers a target mode').toBeTruthy();
  expect(defined(mode).querySelector('select')!.value).toBe('auto');
  await ui.change('Routine name', expected.name);
  await ui.change('Start date', expected.start_date);
  ui.next();
  await weekdaySchedule(ui);
  ui.next();
  await clearParts();
  await ui.change('Split name', at(expected.splits, 0).name);
  for (const part of at(expected.splits, 0).body_parts)
    await ui.click(`Add ${bodyPartLabel(part)}`);
  await ui.click('Add exercise');
  await ui.click('Add exercise');
  for (const [i, ex] of at(expected.splits, 0).exercises.entries()) {
    const sets = ui.labels('Number of sets')[i];
    expect(defined(sets).querySelector('input'), 'default 3 sets').toHaveValue(3);
    const range = (label: string) => at(ui.labels(label), i).querySelector('input');
    expect(range('Lower reps')).toHaveValue(8);
    expect(range('Upper reps')).toHaveValue(12);
    await ui.change('Exercise name', ex.exercise, i);
    await ui.change(
      'Current total weight (kg, including machine base weight)',
      String(ex.weight),
      i,
    );
    await ui.change('Current reps', String(ex.reps), i);
  }
  ui.next();
  expect(ui.heading()).toHaveTextContent('Step 4 of 4 · 12-week preview');
  expect(
    [...document.querySelectorAll('label')].filter((el) =>
      /^(Increase amount|Decrease amount)/.test(ui.text(el).trim()),
    ),
    'no manual per-week amounts in auto mode',
  ).toHaveLength(0);
  const preview = ui.text();
  // #28: targets advance per session of the split (here 3 sessions a week), grouped by week.
  expect(preview).toMatch(
    /Week 1: Session 1 100 kg × 10 reps \(Start\), Session 2 100 kg × 11 reps \(Reps \+1\), Session 3 100 kg × 12 reps \(Reps \+1\)/,
  );
  expect(preview).toMatch(/Week 2: Session 1 105 kg × 8 reps \(Increase \+5 kg\)/);
  expect(preview).toMatch(
    /Week 4 deload: Session 1 100 kg × 8 reps \(Deload\), Session 2 100 kg × 8 reps \(Deload\)/,
  );
  // #86: light weights also go up by the 5 kg default increment.
  expect(preview).toMatch(
    /Week 1: Session 1 40 kg × 12 reps \(Start\), Session 2 45 kg × 8 reps \(Increase \+5 kg\)/,
  );
  expect(preview).toMatch(/Week 12 deload: Session 1 0 kg × 12 reps \(Deload\)/);
  expect(ui.nonGet(), 'preview sends nothing').toHaveLength(0);
  await ui.save();
  await saveSettled();
  const post = ui.requests.find((r) => r.method === 'POST');
  expect(post).toBeTruthy();
  expect(post!.body).toEqual(expected);
  await waitFor(() =>
    expect(ui.shows(/Week 5: Session 1 110 kg × 9 reps \(Reps \+1\)/).length).toBeGreaterThan(0),
  );
});

test('a new routine defaults to a cycle and fills each split count with its cycle and parts (#88)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'Cycle routine');
  await ui.change('Start date', '2026-10-21');
  ui.next();
  const value = (label: string) =>
    at(ui.labels(label), 0).querySelector<HTMLInputElement | HTMLSelectElement>('input, select')!
      .value;
  expect(value('Workout schedule type')).toBe('cycle');
  expect(ui.labels('Rest weekdays')).toHaveLength(0);
  const partsOf = (i: number) =>
    at(
      [...document.querySelectorAll('fieldset')].filter((el) =>
        ui.text(el).startsWith(`Split ${i + 1}`),
      ),
      0,
    ).querySelectorAll('ol li');
  const listed = (i: number) =>
    [...partsOf(i)].map((li) => ui.text(li).replace('Delete', '').trim());
  for (const [count, train, rest, parts] of [
    [
      2,
      '2',
      '1',
      [
        ['등', '가슴', '이두', '삼두'],
        ['하체-앞', '하체-뒤', '복근', '어깨'],
      ],
    ],
    [
      3,
      '3',
      '1',
      [
        ['등', '이두'],
        ['하체-앞', '하체-뒤', '복근'],
        ['가슴', '어깨', '삼두'],
      ],
    ],
    [4, '4', '1', [['등'], ['가슴', '이두'], ['하체-앞', '하체-뒤', '복근'], ['어깨', '삼두']]],
    [5, '5', '2', [['가슴'], ['등'], ['하체-앞', '하체-뒤'], ['어깨'], ['이두', '삼두', '복근']]],
  ] as const) {
    await ui.change('Split type', String(count));
    expect(value('Consecutive workout days')).toBe(train);
    expect(value('Consecutive rest days')).toBe(rest);
    ui.next();
    parts.forEach((expected, i) =>
      expect(listed(i), `${count}-day split ${i + 1}`).toEqual(expected.map(bodyPartLabel)),
    );
    await ui.click('Previous');
  }
  await ui.change('Split type', '1');
  ui.next();
  expect(listed(0)).toEqual(
    ['가슴', '등', '어깨', '이두', '삼두', '하체-앞', '하체-뒤', '복근'].map(bodyPartLabel),
  );
  expect(screen.queryByRole('button', { name: 'Add Arms' })).toBeNull();
  // The defaults stay editable and the plan is sent as a cycle.
  await ui.click('Previous');
  await ui.change('Split type', '3');
  await ui.change('Consecutive workout days', '2');
  await ui.toStep(4);
  await ui.save();
  await saveSettled();
  const body = ui.requests.find((r) => r.method === 'POST')!.body as Plan & {
    schedule_mode: string;
    cycle: object;
  };
  expect(body.schedule_mode).toBe('cycle');
  expect(body.cycle).toEqual({ train_days: 2, rest_days: 1 });
  expect(body.rest_days).toEqual([]);
  expect(body.weekly_workouts).toBe(2);
});

test('a routine exercise can name a machine that the plan keeps (#82)', async () => {
  const expected = autoRoutineInput();
  const ui = mount(false, false, expected as unknown as Plan);
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', expected.name);
  await ui.change('Start date', expected.start_date);
  ui.next();
  await weekdaySchedule(ui);
  ui.next();
  await clearParts();
  await ui.change('Split name', at(expected.splits, 0).name);
  await ui.click('Add Chest');
  await ui.click('Add exercise');
  for (const [i, ex] of at(expected.splits, 0).exercises.slice(0, 2).entries()) {
    await ui.change('Exercise name', ex.exercise, i);
    await ui.change(
      'Current total weight (kg, including machine base weight)',
      String(ex.weight),
      i,
    );
    await ui.change('Current reps', String(ex.reps), i);
  }
  await waitFor(() =>
    expect(at(ui.labels('Machine'), 0).querySelector('option[value="5"]')).not.toBeNull(),
  );
  await ui.change('Machine', '5', 0);
  ui.next();
  await ui.save();
  await saveSettled();
  const post = ui.requests.find((r) => r.method === 'POST');
  const exercises = at((post!.body as Plan).splits, 0).exercises as Record<string, unknown>[];
  expect(at(exercises, 0)['machine_id']).toBe(5);
  // A free exercise omits the field, keeping the plan shape of older routines.
  expect('machine_id' in at(exercises, 1)).toBe(false);
  await waitFor(() =>
    expect(ui.shows(/Benchpress \(Hammer · Leg Press\)/).length).toBeGreaterThan(0),
  );
});

test('the plan view is a region named by the routine with its deload weeks marked (#102)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('View plan');
  const view = await screen.findByRole('region', { name: 'Manual 12-week routine' });
  expect(within(view).getByRole('heading', { level: 3 }).textContent).toBe(
    'Manual 12-week routine',
  );
  const weeks = within(view)
    .getByRole('heading', { level: 4, name: 'Goals by week' })
    .closest('section')!;
  expect(
    [...weeks.querySelectorAll('li[data-deload]')].map((li) => li.textContent.split(' · ')[0]),
  ).toEqual(['Week 4', 'Week 8', 'Week 12']);
  expect(
    within(view).getByRole('heading', { level: 4, name: /Workout schedule/ }),
  ).toBeInTheDocument();
});

test('the 12-week preview heading is an h4 under the plan or the step heading (#102, #105)', async () => {
  const ui = mount(false, false, autoRoutineInput() as unknown as Plan);
  await openRoutines();
  await ui.click('View plan');
  const view = await screen.findByRole('region', { name: autoRoutineInput().name });
  const inView = within(view).getByRole('heading', { name: /12-week projected goals/ });
  expect(inView.tagName).toBe('H4');
  expect(view.querySelectorAll('li[data-deload]').length).toBeGreaterThan(0);

  await ui.click('Create new routine');
  await ui.change('Start date', '2026-10-12');
  await ui.toStep(3);
  await ui.change('Exercise name', 'Squat');
  await ui.change('Current total weight (kg, including machine base weight)', '100');
  await ui.change('Current reps', '8');
  ui.next();
  expect(ui.heading().tagName).toBe('H3');
  const inForm = await within(document.querySelector('form')!).findByRole('heading', {
    name: /12-week projected goals/,
  });
  expect(inForm.tagName).toBe('H4');
});

test('the routine form goes forward one checked step at a time and back to any earlier step (#105)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  const steps = screen.getByRole('navigation', { name: 'Routine steps' });
  expect(ui.heading()).toHaveTextContent('Step 1 of 4 · Basics');
  expect(within(steps).getByText('1. Basics')).toHaveAttribute('aria-current', 'step');
  // Later steps are not reachable from the step list, only through Next.
  expect(within(steps).queryAllByRole('button')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Previous' })).toBeNull();
  expect(screen.queryByLabelText('Split type')).toBeNull();
  // Next checks the current step's required fields in the browser first.
  await ui.click('Next');
  expect(ui.heading()).toHaveTextContent('Step 1 of 4');
  expect(screen.getByRole('textbox', { name: 'Routine name' })).toBeInvalid();
  await ui.change('Routine name', 'Steps');
  await ui.change('Start date', '2026-10-21');
  await ui.click('Next');
  expect(ui.heading()).toHaveTextContent('Step 2 of 4 · Schedule');
  // Focus moves to the new step so it is announced.
  expect(ui.heading()).toHaveFocus();
  expect(screen.getByLabelText('Split type')).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Routine name' })).toBeNull();
  await ui.click('Next');
  expect(ui.heading()).toHaveTextContent('Step 3 of 4 · Splits and exercises');
  // A new routine's exercise has no name yet, so step 3 holds too.
  await ui.click('Next');
  expect(ui.heading()).toHaveTextContent('Step 3 of 4');
  expect(screen.getByRole('combobox', { name: 'Exercise name' })).toBeInvalid();
  await ui.click('2. Schedule');
  expect(ui.heading()).toHaveTextContent('Step 2 of 4');
  await ui.click('Previous');
  expect(ui.heading()).toHaveTextContent('Step 1 of 4');
  expect(screen.getByRole('textbox', { name: 'Routine name' })).toHaveValue('Steps');
  expect(ui.nonGet()).toHaveLength(0);
  // A new routine starts again at step 1.
  await ui.toStep(3);
  await ui.click('Cancel');
  // #647: the form has changes, so Cancel asks before it throws them away.
  await ui.user.click(await screen.findByRole('button', { name: 'Discard' }));
  await ui.click('Create new routine');
  expect(ui.heading()).toHaveTextContent('Step 1 of 4');
});

test('a double tap on Next does not save at once on the last step (#105)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.toStep(4);
  ui.submit();
  expect(ui.nonGet(), 'a save right after reaching the last step is ignored').toHaveLength(0);
  await ui.save();
  await saveSettled();
  expect(ui.nonGet()).toHaveLength(1);
});

test('opening a saved plan shows its button waiting (#173)', async () => {
  const ui = mount();
  const read = deferred();
  const fetch = vi.mocked(globalThis.fetch);
  const real = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (input, init) => {
    if (String(input).endsWith('/api/routines/27')) await read.promise;
    return real(input, init);
  });
  await openRoutines();
  await ui.click('View plan');
  const button = screen.getByRole('button', { name: 'View plan' });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('aria-busy', 'true');
  // A draft opened now would be closed by the arriving plan.
  expect(screen.getByRole('button', { name: 'Create new routine' })).toBeDisabled();
  read.resolve();
  await screen.findByRole('region', { name: 'Manual 12-week routine' });
  expect(screen.getByRole('button', { name: 'View plan' })).toBeEnabled();
});

test('a split takes cardio items with 12 weekly targets that the plan keeps (#117)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'Cardio routine');
  await ui.change('Start date', '2026-10-19');
  await ui.toStep(3);
  await ui.change('Exercise name', 'Squat');
  await ui.change('Current total weight (kg, including machine base weight)', '100');
  await ui.change('Current reps', '8');
  await ui.click('Add cardio');
  await ui.change('Week 1 minutes', '30');
  await ui.click('Add cardio');
  await ui.change('Cardio type', 'rowing', 1);
  await ui.change('Intensity', 'interval', 1);
  // An interval item swaps the target for its structure.
  expect(ui.labels('Week 1 minutes')).toHaveLength(1);
  await ui.change('Repeats', '8');
  await ui.change('Recovery seconds', '90');
  ui.next();
  const preview = screen.getByRole('heading', { name: 'Cardio · 12 weeks' }).closest('section')!;
  expect(ui.text(preview)).toContain(
    'Week 1 30 min, Week 2 33 min, Week 3 36 min, Week 4 deload 29 min, Week 5 40 min',
  );
  expect(ui.text(preview)).toContain('Rowing · Interval · 8 × 1:00 work / 1:30 recovery');
  await ui.save();
  await saveSettled();
  const post = ui.requests.find((r) => r.method === 'POST')!.body as {
    splits: { cardio?: unknown }[];
  };
  expect(at(post.splits, 0).cardio).toEqual([
    { kind: 'running', intensity: 'zone2', minutes: 30 },
    {
      kind: 'rowing',
      intensity: 'interval',
      interval: { repeats: 8, work_sec: 60, recovery_sec: 90 },
    },
  ]);
  // Splits without cardio keep the older plan shape.
  expect(post.splits.slice(1).every((s) => !('cardio' in s))).toBe(true);
  await waitFor(() =>
    expect(ui.shows(/Cardio · Running · Zone 2 · 30 min/).length).toBeGreaterThan(0),
  );
});

test('removing a cardio item or switching it to distance keeps one target (#117)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.toStep(3);
  await ui.click('Add cardio');
  await ui.change('Week 1 minutes', '20');
  await ui.change('Target', 'distance');
  expect(ui.labels('Week 1 minutes')).toHaveLength(0);
  await ui.change('Week 1 km', '5');
  // Trying Interval and coming back keeps the typed distance.
  await ui.change('Intensity', 'interval');
  await ui.change('Intensity', 'tempo');
  expect(at(ui.labels('Week 1 km'), 0).querySelector('input')).toHaveValue(5);
  // Repeated field names carry their split and item for screen readers.
  expect(
    screen.getByRole('spinbutton', { name: /^Week 1 km \(split 1, cardio 1\)/ }),
  ).toBeInTheDocument();
  ui.next();
  expect(ui.text()).toContain('Week 2 5.5 km, Week 3 6.1 km, Week 4 deload 4.8 km');
  await ui.click('Previous');
  await ui.click('Delete split 1 cardio 1');
  ui.next();
  expect(screen.queryByRole('heading', { name: 'Cardio · 12 weeks' })).toBeNull();
});

test('View plan asks before it discards an open draft, and Keep editing keeps it (#312)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'Unsaved routine');
  await ui.click('View plan');
  const dialog = await screen.findByRole('dialog', {
    name: 'Discard the new routine you are entering?',
  });
  expect(ui.requests.some((r) => r.path === '/api/routines/27')).toBe(false);

  await ui.user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('button', { name: 'View plan' })).toHaveFocus();
  expect(ui.form()).toHaveLength(1);
  expect(screen.getByDisplayValue('Unsaved routine')).toBeInTheDocument();
  expect(ui.requests.some((r) => r.path === '/api/routines/27')).toBe(false);

  await ui.click('View plan');
  const again = await screen.findByRole('dialog');
  await ui.user.click(within(again).getByRole('button', { name: 'Discard and view plan' }));
  await screen.findByRole('region', { name: 'Manual 12-week routine' });
  expect(ui.form()).toHaveLength(0);
});

test('View plan without a draft opens the plan without asking (#312)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('View plan');
  await screen.findByRole('region', { name: 'Manual 12-week routine' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(ui.form()).toHaveLength(0);
});

test('a plan that fails to load after Discard keeps the draft and shows the error (#312)', async () => {
  const ui = mount();
  const fetch = vi.mocked(globalThis.fetch);
  const real = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (input, init) =>
    String(input).endsWith('/api/routines/27')
      ? json({ error: 'Plan lookup failed' }, 503)
      : real(input, init),
  );
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'Unsaved routine');
  await ui.click('View plan');
  await ui.user.click(await screen.findByRole('button', { name: 'Discard and view plan' }));
  expect(await screen.findByText('Plan lookup failed')).toBeInTheDocument();
  expect(ui.form()).toHaveLength(1);
  expect(screen.getByDisplayValue('Unsaved routine')).toBeInTheDocument();
});

test('Create new routine asks before it discards an open draft (#323)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'Unsaved routine');
  ui.next();
  await ui.click('Create new routine');
  const dialog = await screen.findByRole('dialog', {
    name: 'Discard the new routine you are entering?',
  });
  expect(dialog).toHaveTextContent('Starting over clears the new routine form');

  await ui.user.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('button', { name: 'Create new routine' })).toHaveFocus();
  expect(ui.heading()).toHaveTextContent(/^Step 2 of 4/);
  await ui.toStep(1);
  expect(screen.getByDisplayValue('Unsaved routine')).toBeInTheDocument();

  await ui.click('Create new routine');
  await ui.user.click(await screen.findByRole('button', { name: 'Discard and start over' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(ui.form()).toHaveLength(1);
  expect(ui.heading()).toHaveTextContent(/^Step 1 of 4/);
  expect(screen.queryByDisplayValue('Unsaved routine')).toBeNull();
  expect(ui.nonGet()).toHaveLength(0);

  // The same dialog asked from View plan keeps its own wording.
  await ui.click('View plan');
  const fromPlan = await screen.findByRole('dialog');
  expect(fromPlan).toHaveTextContent('Opening this plan closes the new routine form');
  expect(within(fromPlan).getByRole('button', { name: 'Discard and view plan' })).toBeEnabled();
});

// #385: changing the split count keeps what the user customised.
test('changing the split count keeps a split whose body parts were customised (#385)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'Custom split');
  await ui.change('Start date', '2026-10-21');
  ui.next();
  const listed = (i: number) =>
    at(
      [...document.querySelectorAll('fieldset')].filter((el) =>
        ui.text(el).startsWith(`Split ${i + 1}`),
      ),
      0,
    ).querySelectorAll('ol li');
  const names = (i: number) => [...listed(i)].map((li) => ui.text(li).replace('Delete', '').trim());
  await ui.change('Split type', '2');
  ui.next();
  // Remove the last default part of split 1 (the user's customisation).
  fireEvent.click(within(listed(0)[3] as HTMLElement).getByRole('button', { name: /Delete/ }));
  const customised = names(0);
  expect(customised).toHaveLength(3);
  await ui.click('Previous');
  await ui.change('Split type', '3');
  ui.next();
  expect(names(0)).toEqual(customised);
  // The split that was not customised follows the new count's default.
  expect(names(1)).toEqual(['하체-앞', '하체-뒤', '복근'].map(bodyPartLabel));
  // A new split gets its default parts.
  expect(names(2)).toEqual(['가슴', '어깨', '삼두'].map(bodyPartLabel));
});

// #646: the page starts with the shared page header, one h1, like the other pages.
test('the Routine Builder page has a single h1 from the page header', async () => {
  mount();
  await openRoutines();
  const h1 = screen.getAllByRole('heading', { level: 1 });
  expect(h1).toHaveLength(1);
  expect(h1[0]).toHaveTextContent('Routine Builder');
});

// #647: the new routine form asks before its changes are thrown away.
const leaveQuestion = () => screen.queryByRole('dialog', { name: /unsaved changes/ });

test('Cancel on an untouched routine form closes it without asking', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.click('Cancel');
  await waitFor(() =>
    expect(screen.queryByRole('navigation', { name: 'Routine steps' })).toBeNull(),
  );
  expect(leaveQuestion()).toBeNull();
});

test('Cancel after a change asks; Keep editing keeps the form and Discard closes it', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'My plan');
  await ui.click('Cancel');
  expect(await screen.findByRole('dialog', { name: /unsaved changes/ })).toBeInTheDocument();
  await ui.user.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(leaveQuestion()).toBeNull());
  expect(screen.getByRole('navigation', { name: 'Routine steps' })).toBeInTheDocument();
  await ui.click('Cancel');
  await ui.user.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() =>
    expect(screen.queryByRole('navigation', { name: 'Routine steps' })).toBeNull(),
  );
});

test('a menu link with a changed routine form asks first; Keep editing stays, Discard leaves', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'My plan');
  await ui.user.click(within(fullMenu()).getByRole('link', { name: 'My Goals' }));
  expect(await screen.findByRole('dialog', { name: /unsaved changes/ })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/routines');
  await ui.user.click(screen.getByRole('button', { name: 'Keep editing' }));
  await waitFor(() => expect(leaveQuestion()).toBeNull());
  expect(window.location.pathname).toBe('/routines');
  await ui.user.click(within(fullMenu()).getByRole('link', { name: 'My Goals' }));
  await ui.user.click(await screen.findByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(window.location.pathname).toBe('/goals'));
});

test('a menu link with an untouched routine form just goes', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.user.click(within(fullMenu()).getByRole('link', { name: 'My Goals' }));
  await waitFor(() => expect(window.location.pathname).toBe('/goals'));
  expect(leaveQuestion()).toBeNull();
});

// #669: the changed form is also kept as a local draft, because the browser's Back button cannot be
// blocked: Back loses nothing and the draft is offered again.
const routineDraftKey = 'workout-memo:routine-draft:v1';
const routineDraftCard = () => screen.queryByRole('region', { name: 'Routine draft' });

test('Back from a changed routine form keeps the draft and offers it again (#669)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'My plan');
  await ui.toStep(2);
  expect(routineDraftCard()).toBeNull();
  act(() => window.history.back());
  await waitFor(() => expect(window.location.pathname).not.toBe('/routines'));
  await openRoutines();
  const card = await screen.findByRole('region', { name: 'Routine draft' });
  expect(screen.queryByRole('navigation', { name: 'Routine steps' })).toBeNull();
  await ui.user.click(within(card).getByRole('button', { name: 'Restore draft' }));
  expect(ui.heading()).toHaveTextContent('Step 2 of 4');
  expect(routineDraftCard()).toBeNull();
  await ui.toStep(1);
  expect(
    defined(ui.labels('Routine name')[0]).querySelector<HTMLInputElement>('input'),
  ).toHaveValue('My plan');
  // The restored form still has changes, so Cancel still asks.
  await ui.click('Cancel');
  expect(await screen.findByRole('dialog', { name: /unsaved changes/ })).toBeInTheDocument();
});

test('Discard draft removes the offer and the kept copy (#669)', async () => {
  localStorage.setItem(
    routineDraftKey,
    JSON.stringify({
      format: 1,
      savedAt: Date.now(),
      step: 0,
      plan: { ...newPlan(), name: 'Old plan' },
    }),
  );
  const ui = mount();
  await openRoutines();
  const card = await screen.findByRole('region', { name: 'Routine draft' });
  await ui.user.click(within(card).getByRole('button', { name: 'Discard draft' }));
  await waitFor(() => expect(routineDraftCard()).toBeNull());
  expect(localStorage.getItem(routineDraftKey)).toBeNull();
});

test('an untouched form is not kept; changes are; Discard in the Cancel question deletes the copy (#669)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  expect(localStorage.getItem(routineDraftKey)).toBeNull();
  await ui.change('Routine name', 'My plan');
  await waitFor(() => expect(localStorage.getItem(routineDraftKey)).not.toBeNull());
  await ui.click('Cancel');
  await ui.user.click(await screen.findByRole('button', { name: 'Discard' }));
  expect(localStorage.getItem(routineDraftKey)).toBeNull();
  expect(routineDraftCard()).toBeNull();
});

test('saving the routine deletes the kept draft (#669)', async () => {
  const ui = mount();
  await openRoutines();
  await ui.click('Create new routine');
  await ui.change('Routine name', 'My plan');
  await waitFor(() => expect(localStorage.getItem(routineDraftKey)).not.toBeNull());
  await ui.toStep(4);
  await ui.save();
  await saveSettled();
  expect(localStorage.getItem(routineDraftKey)).toBeNull();
});

test('a stored draft that is old, damaged or the wrong shape is ignored (#669)', async () => {
  for (const stored of [
    '{not json',
    JSON.stringify({ format: 1, savedAt: Date.now(), step: 0, plan: { name: 5 } }),
    JSON.stringify({
      format: 1,
      savedAt: Date.now() - 8 * 86400000,
      step: 0,
      plan: newPlan(),
    }),
    JSON.stringify({ format: 1, savedAt: Date.now(), step: 9, plan: newPlan() }),
  ]) {
    localStorage.setItem(routineDraftKey, stored);
    mount();
    await openRoutines();
    expect(routineDraftCard(), stored).toBeNull();
    cleanup();
  }
});
