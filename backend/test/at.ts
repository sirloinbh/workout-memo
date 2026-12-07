/**
 * Reads for tests under `noUncheckedIndexedAccess` (#581). `rows[0]` is `T | undefined` there; these return the value
 * or throw a readable error, so a missing row fails the test where it happened instead of at a later `.x`. The shape
 * matches `frontend/src/test/at.ts`.
 */

/** The item at `index` (a negative index counts from the end); throws a RangeError when there is none. */
export function at<T>(list: ArrayLike<T>, index: number): T {
  const i = index < 0 ? list.length + index : index;
  if (!Number.isInteger(i) || i < 0 || i >= list.length) {
    throw new RangeError(`expected an item at index ${index}, but the list has ${list.length}`);
  }
  return list[i] as T;
}

/** `value` itself, or a thrown TypeError naming `what` when it is null or undefined (a failed find, a regex group). */
export function defined<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new TypeError(`expected ${what} to be defined`);
  return value;
}
