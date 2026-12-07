import { type Plan, routineSteps } from './model';

// #669: the routine form's state is kept in this browser while it has changes, so the browser's Back
// button, a reload or a closed tab loses nothing; the page offers the draft again on the next visit.
// A routine is entered over several minutes, so the draft lives a week, like the workout editor's.
type StoredDraft = { format: 1; savedAt: number; step: number; plan: Plan };
const storageKey = 'workout-memo:routine-draft:v1';
const lifetime = 7 * 86400000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether stored data has the shape of a routine form; anything else is ignored, never rendered. */
function isPlan(value: unknown): value is Plan {
  if (!isRecord(value)) return false;
  return (
    typeof value['name'] === 'string' &&
    typeof value['start_date'] === 'string' &&
    Number.isInteger(value['split_count']) &&
    Array.isArray(value['rest_days']) &&
    Array.isArray(value['splits']) &&
    value['splits'].length > 0 &&
    value['splits'].every(
      (s) => isRecord(s) && typeof s['name'] === 'string' && Array.isArray(s['exercises']),
    ) &&
    (value['weeks'] === undefined || Array.isArray(value['weeks']))
  );
}

export function readRoutineDraft(): StoredDraft | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const stored: unknown = JSON.parse(raw);
    if (!isRecord(stored)) return null;
    const { format, savedAt, step, plan } = stored;
    if (
      format !== 1 ||
      typeof savedAt !== 'number' ||
      !Number.isFinite(savedAt) ||
      savedAt > Date.now() ||
      Date.now() - savedAt > lifetime ||
      typeof step !== 'number' ||
      !Number.isInteger(step) ||
      step < 0 ||
      step >= routineSteps.length ||
      !isPlan(plan)
    )
      return null;
    return { format: 1, savedAt, step, plan };
  } catch {
    return null;
  }
}

export function writeRoutineDraft(plan: Plan, step: number) {
  try {
    const stored: StoredDraft = { format: 1, savedAt: Date.now(), step, plan };
    localStorage.setItem(storageKey, JSON.stringify(stored));
  } catch {
    // Storage may be full or blocked: the form still works, it just is not kept.
  }
}

export function clearRoutineDraft() {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // Nothing to clear when storage is blocked.
  }
}
