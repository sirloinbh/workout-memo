import { bodyParts, legacyBodyParts } from '../../shared/contract';
import { requestJson } from './lib/api';

export const card = 'mt-5 gap-0 py-0 shadow-none';
export const cardHeader = 'px-4 pt-5 md:px-6 md:pt-6';
export const cardContent = 'px-4 pt-2 pb-3 md:px-6 md:pb-4';
export const hint = 'rounded-md bg-muted p-3 text-meta text-muted-foreground';
export const value = '[overflow-wrap:anywhere]';
// #88: 이두·삼두 replace 팔 for new choices; a saved 팔 is still listed so it can be cleared.
export const parts: string[] = [...bodyParts];
export const legacyParts: string[] = [...legacyBodyParts];
type PersonalRecord = { value: number; weight: number; reps: number; date: string; ties: number };
export type Exercise = {
  key: string;
  exercise: string;
  body_parts: string[];
  set_count: number;
  last_date: string;
  unknown_base_sets: number;
  bodyweight_sets: number;
  prs: {
    max_weight: PersonalRecord | null;
    max_reps: PersonalRecord | null;
    max_set_volume: PersonalRecord | null;
    actual_1rm: PersonalRecord | null;
    estimated_1rm: PersonalRecord | null;
  };
  trend: {
    date: string;
    max_weight: number | null;
    max_reps: number;
    max_set_volume: number | null;
    estimated_1rm: number | null;
  }[];
};
export type Week = {
  week_start: string;
  week_end: string;
  sets: number;
  volume: number;
  parts: { body_part: string; sets: number; volume: number }[];
};
export type Result = {
  from: string;
  to: string;
  today: string;
  exercises: Exercise[];
  weeks: Week[];
};

export const fmt = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
const shift = (date: string, days: number) => {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
// Monday-start weeks ending with the week that contains the anchor date.
export function analysisRange(anchor: string, weeks: number) {
  const day = new Date(anchor + 'T12:00:00Z').getUTCDay();
  const monday = shift(anchor, -((day + 6) % 7));
  return { from: shift(monday, -7 * (weeks - 1)), to: shift(monday, 6) };
}
export const request = <T>(path: string, body?: unknown) =>
  requestJson<T>('/api' + path, { method: body ? 'PUT' : 'GET', body });
// #125: one line per exercise in the list: best weight, estimated 1RM and the last date.
export const summary = (x: Exercise) =>
  [
    x.prs.max_weight ? `Best ${fmt(x.prs.max_weight.value)}kg` : 'No weight recorded',
    x.prs.estimated_1rm ? `Est. 1RM ${fmt(x.prs.estimated_1rm.value)}kg` : null,
    x.last_date,
  ]
    .filter(Boolean)
    .join(' · ');
export const record = (
  r: PersonalRecord | null,
  value: (r: PersonalRecord) => string,
  none: string,
) => (r ? `${value(r)} · ${r.date}${r.ties > 1 ? ` · ${r.ties} tied` : ''}` : none);
