import { addDays, type Feedback } from '../../../shared/contract';
import { dateTitle } from '../date';
import { serviceToday } from '../lib/format';
import type { NoticeValue } from '../lib/use-notice';

export type SetRow = {
  exercise: string;
  machine_id: number | null;
  // #383: undefined only while the field is emptied in the editor; saved rows always have both.
  weight: number | undefined;
  reps: number | undefined;
  notes: string;
  // Missing on rows saved before completion tracking; those count as completed.
  completed?: boolean;
  rpe?: number | null;
  // #382: a client-side id, so a row keeps its own state when another set is removed. It never leaves
  // the browser: saving strips it.
  _key?: string;
  // #531: sets of one exercise share a group id, so the editor shows the name once. Client-only like `_key`; saving strips
  // it and the API still carries the exercise on every set.
  _group?: string;
};
let keyCounter = 0;
const newSetKey = () => `${Date.now().toString(36)}-${(keyCounter++).toString(36)}`;
export const newGroupKey = () => `g${newSetKey()}`;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/**
 * Gives every set a unique `_key`; a set copied from another one (add set) gets its own. A set without a `_group`
 * (an old workout or draft) joins the group of the set before it when both have the same exercise name, else it
 * starts a new group (#531): consecutive equal names form one exercise, equal names apart stay separate.
 */
export function withSetKeys<T extends { sets?: SetRow[] }>(editor: T): T;
export function withSetKeys<T extends { sets?: SetRow[] }>(editor: T | null): T | null;
export function withSetKeys<T extends { sets?: SetRow[] }>(editor: T | null): T | null {
  if (!editor?.sets) return editor;
  const seen = new Set<string>();
  let previous: SetRow | undefined;
  return {
    ...editor,
    sets: editor.sets.map((s) => {
      const key = s._key && !seen.has(s._key) ? s._key : newSetKey();
      seen.add(key);
      const group =
        s._group ??
        (previous?._group && sameName(previous.exercise, s.exercise)
          ? previous._group
          : newGroupKey());
      const next = s._key === key && s._group === group ? s : { ...s, _key: key, _group: group };
      previous = next;
      return next;
    }),
  };
}
/** The editor as the server gets it, without the client ids. */
export function withoutSetKeys<T extends { sets?: SetRow[] }>(editor: T): T {
  if (!editor.sets) return editor;
  return {
    ...editor,
    sets: editor.sets.map(({ _key: _ignored, _group: _ignoredGroup, ...s }) => s),
  };
}
/** The runs of consecutive sets that share a group: one exercise each, with the indexes of its sets. */
export function setGroups(sets: readonly SetRow[]) {
  const groups: { key: string; indexes: number[] }[] = [];
  sets.forEach((s, i) => {
    const last = groups.at(-1);
    if (last && s._group !== undefined && last.key === s._group) last.indexes.push(i);
    else groups.push({ key: s._group ?? `set-${i}`, indexes: [i] });
  });
  return groups;
}
// Only completed sets are actual performance for statistics and goals.
export const done = (s: SetRow) => s.completed !== false;
// #268: below 480px a set field's name sits beside it, not above, so a set card fits between
// the pinned save bar; a fixed width lines the fields up.
export const setFieldName = 'w-20 shrink-0 min-[480px]:w-auto';
export const setField =
  'mb-0 text-meta max-[480px]:flex-row max-[480px]:items-center max-[480px]:[&>:last-child]:min-w-0 max-[480px]:[&>:last-child]:flex-1';
export type LastSets = {
  date: string;
  machine_id?: number | null;
  sets: { weight: number; reps: number }[];
};
/**
 * #756: the sets with last time's weights and reps in the exercise block `indexes`. Finished sets stay as they are; the
 * planned ones are replaced, so the block ends up with as many sets as last time.
 */
export function withLastSets(
  sets: readonly SetRow[],
  indexes: readonly number[],
  last: LastSets,
  machineIds: ReadonlySet<number>,
): SetRow[] {
  const inBlock = new Set(indexes);
  const block = sets.filter((_, i) => inBlock.has(i));
  const [head] = block;
  if (!head) return [...sets];
  const machine =
    head.machine_id ??
    (last.machine_id != null && machineIds.has(last.machine_id) ? last.machine_id : null);
  const planned = last.sets.slice(block.filter(done).length).map((s) => ({
    exercise: head.exercise,
    ...(head._group === undefined ? {} : { _group: head._group }),
    machine_id: machine,
    weight: s.weight,
    reps: s.reps,
    notes: '',
    completed: false,
    rpe: null,
  }));
  const filled = block.flatMap((s) => {
    if (done(s)) return [s];
    const next = planned.shift();
    return next ? [next] : [];
  });
  const start = indexes[0] ?? 0;
  const room = 200 - (sets.length - block.length);
  return [
    ...sets.slice(0, start),
    ...[...filled, ...planned].slice(0, room),
    ...sets.slice(start).filter((_, i) => !inBlock.has(start + i)),
  ];
}
/** #756: a new, unsaved workout on `date` with the sets of a saved one, none of them done. */
export function repeatedWorkout(w: Workout, date: string, machineIds: ReadonlySet<number>) {
  return {
    date,
    title: w.title === dateTitle(cleanDate(w.date)) ? dateTitle(date) : w.title,
    notes: '',
    feedback: null,
    sets: w.sets.map((s) => ({
      exercise: s.exercise,
      machine_id: s.machine_id != null && machineIds.has(s.machine_id) ? s.machine_id : null,
      weight: Number(s.weight),
      reps: s.reps,
      notes: '',
      completed: false,
      rpe: null,
    })),
  };
}
export const repeatTapWindow = 700;
export type Workout = {
  id: number;
  version?: number;
  date: string;
  title: string;
  notes: string;
  // #83: how the whole workout felt; null or missing means not recorded.
  feedback?: Feedback | null;
  sets: SetRow[];
};
export const feedbackLabels: Record<Feedback, string> = {
  hard: 'Hard',
  medium: 'Medium',
  easy: 'Easy',
};
export type Machine = {
  id: number;
  brand_id: number;
  brand: string;
  name: string;
  base_weight: number | null;
  notes: string;
  official_weight_id?: number | null | undefined;
  official_status?: OfficialWeight['status'] | null;
  official_model_name?: string | null;
  official_setting?: string | null;
  official_raw_value?: number | null;
  official_raw_unit?: string | null;
  official_weight_kg?: number | null;
  official_basis?: OfficialWeight['basis'];
  official_source_url?: string | null;
  official_checked_date?: string | null;
  // #84: whether the machine is for a single-joint exercise; shown in the list only.
  single_joint?: boolean;
};
// Manufacturer starting resistance (no plates). Reference only: never added to a set total.
export type OfficialWeight = {
  id: number;
  brand: string;
  lineup: string;
  model_number: string;
  model_name: string;
  official_item_name: string;
  setting: string;
  status: 'verified' | 'unverified' | 'conflict';
  raw_value: number | null;
  raw_unit: string | null;
  official_kg_text: string | null;
  weight_kg: number | null;
  basis: 'per_arm' | 'combined' | 'unspecified' | null;
  source_url: string | null;
  checked_date: string;
  notes: string;
};
export const basisLabel = {
  per_arm: 'One side',
  combined: 'Combined',
  unspecified: 'No reference shown',
} as const;
export function officialLabel(r: {
  status?: OfficialWeight['status'] | null | undefined;
  raw_value?: number | null | undefined;
  raw_unit?: string | null | undefined;
  weight_kg?: number | null | undefined;
  basis?: OfficialWeight['basis'] | undefined;
}) {
  if (r.status !== 'verified' && r.status !== 'conflict') return 'Official value unconfirmed';
  if (r.raw_value === null || r.raw_value === undefined || r.weight_kg == null)
    return 'Official value unconfirmed';
  const raw = r.raw_unit === 'kg' ? '' : `${fmt(r.raw_value)} ${r.raw_unit} = `;
  return (
    `${raw}${fmt(r.weight_kg)} kg · ${r.basis ? basisLabel[r.basis] : 'Basis not stated'}` +
    (r.status === 'conflict' ? ' · Official sources disagree' : '')
  );
}
/** #757: Extend proposes an end date four weeks ahead, counted with today; the user can still change it. */
export const extendedDeadline = (from: string) => addDays(from, 27);
export type Goal = {
  id: number;
  exercise: string;
  target_weight: number;
  target_reps: number;
  start_date: string;
  deadline: string;
  achieved: boolean;
  /** #644: the heaviest completed set with at least the target reps in the period; null if none. */
  best_weight: number | null;
};
export const iso = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
export const today = () => serviceToday();
// Calendar dates use UTC arithmetic so device time zones and DST cannot shift boundaries.
export const calendarDate = (value: string) => new Date(value + 'T12:00:00Z');
export const cleanDate = (v: string) => v.slice(0, 10);
export const dateLabel = (v: string) =>
  calendarDate(cleanDate(v)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  });
export const vol = (w: Workout) =>
  w.sets.filter(done).reduce((n, s) => n + Number(s.weight) * (s.reps ?? 0), 0);
export const fmt = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
// #105: weight − / + moves by 5 kg (user decision); typing still allows 0.25 kg.
export const weightStep = 5;
// #223: the save progress line ("Saving…", "Saved to server") as a polite Notice.
/** #736: what a list without rows may say: only a loaded one is empty. */
export type ListState = 'loading' | 'failed' | 'ready';
export const statusNotice = (text: string): NoticeValue | undefined =>
  text ? { kind: 'status', text } : undefined;
// #62: every page has its own URL, so refresh, links and back navigation keep it.
export const pages = {
  // #504: the day log is the start page. The Week and 12-week views are periods of the
  // dashboard (#535); their old addresses redirect there.
  journal: '/',
  overview: '/dashboard',
  goals: '/goals',
  analysis: '/analysis',
  routines: '/routines',
  body: '/body',
  machines: '/machines',
  // #561: the long-term goal as levels Lv0 to Lv11 (central module, project-standards#1268).
  level: '/level',
  backup: '/backup',
  settings: '/settings',
} as const;
export type Page = keyof typeof pages;
// #115: the journal's record kinds; Strength is the default and has no address parameter.
export type JournalTab = 'strength' | 'cardio';
export const journalTabs = [
  { value: 'strength', label: 'Strength' },
  { value: 'cardio', label: 'Cardio' },
] as const satisfies readonly { value: JournalTab; label: string }[];
export const periodOptions = [
  { value: 'day', label: '1 day' },
  { value: 'week', label: '1 week' },
  { value: 'month', label: '1 month' },
  { value: '4weeks', label: '4 weeks' },
  { value: '12weeks', label: '12 weeks' },
  { value: 'custom', label: 'Custom' },
];

export const isLogPage = (page: Page) => page === 'journal';
/** The period a log page opens with until a preset is chosen on it. */
export const logPeriod: Partial<Record<Page, string>> = {
  journal: 'day',
};

const startPeriods = ['day', 'week', 'month', '4weeks', '12weeks'];
/** A period named in the address (?period=12weeks, #535), or undefined. */
export const periodFromSearch = (search: string) => {
  const value = new URLSearchParams(search).get('period');
  return value && startPeriods.includes(value) ? value : undefined;
};
/** The address query with the period set, keeping the other parameters. */
export const withPeriod = (search: string, period: string) => {
  const params = new URLSearchParams(search);
  params.set('period', period);
  return '?' + params.toString();
};

export const pageOf = (path: string) =>
  (Object.keys(pages) as Page[]).find((key) => pages[key] === path.replace(/(.)\/$/, '$1'));
